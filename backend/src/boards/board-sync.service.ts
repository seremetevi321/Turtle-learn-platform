import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  BoardElement,
  MAX_ELEMENTS_PER_BOARD,
  isNewer,
  sanitizeElement,
} from './board-elements';

export interface BoardFile {
  url: string;
  mimeType: string;
}

interface LiveScene {
  elements: Map<string, BoardElement>;
  files: Record<string, BoardFile>;
  dirty: boolean;
  flushTimer?: NodeJS.Timeout;
}

/** Через сколько после последней правки доска пишется в базу */
const FLUSH_DELAY_MS = 2000;

/**
 * Живые доски в памяти сервера.
 *
 * Пока доска открыта, правки сливаются здесь (по тому же правилу версий,
 * что у Excalidraw) и пишутся в базу не чаще раза в 2 секунды, а не на
 * каждое движение ручки. Когда из доски выходит последний участник, она
 * сохраняется и выгружается из памяти.
 *
 * Рассчитано на один процесс сервера — как и весь проект сейчас.
 */
@Injectable()
export class BoardSyncService implements OnModuleDestroy {
  private readonly logger = new Logger(BoardSyncService.name);
  private readonly scenes = new Map<string, LiveScene>();
  private readonly loading = new Map<string, Promise<LiveScene>>();

  constructor(private readonly prisma: PrismaService) {}

  /** Сцена из памяти, а если её там нет — из базы */
  private async scene(boardId: string): Promise<LiveScene> {
    const live = this.scenes.get(boardId);
    if (live) return live;
    let pending = this.loading.get(boardId);
    if (!pending) {
      pending = this.prisma.board
        .findUniqueOrThrow({
          where: { id: boardId },
          select: { elements: true, files: true },
        })
        .then((board) => {
          const elements = new Map<string, BoardElement>();
          for (const raw of (board.elements as unknown[]) ?? []) {
            const el = sanitizeElement(raw);
            if (el) elements.set(el.id, el);
          }
          const scene: LiveScene = {
            elements,
            files: (board.files ?? {}) as unknown as Record<string, BoardFile>,
            dirty: false,
          };
          this.scenes.set(boardId, scene);
          return scene;
        })
        .finally(() => this.loading.delete(boardId));
      this.loading.set(boardId, pending);
    }
    return pending;
  }

  async snapshot(boardId: string) {
    const scene = await this.scene(boardId);
    return {
      elements: [...scene.elements.values()],
      files: scene.files,
    };
  }

  /**
   * Слить правки. Возвращает принятые элементы — их и стоит разослать
   * остальным: старые версии (пришедшие с опозданием) никому не нужны.
   */
  async apply(boardId: string, incoming: unknown[]) {
    const scene = await this.scene(boardId);
    const accepted: BoardElement[] = [];
    for (const raw of incoming) {
      const el = sanitizeElement(raw);
      if (!el) continue;
      const existing = scene.elements.get(el.id);
      if (!existing && scene.elements.size >= MAX_ELEMENTS_PER_BOARD) continue;
      if (isNewer(el, existing)) {
        scene.elements.set(el.id, el);
        accepted.push(el);
      }
    }
    if (accepted.length) this.markDirty(boardId, scene);
    return accepted;
  }

  async addFile(boardId: string, fileId: string, file: BoardFile) {
    const scene = await this.scene(boardId);
    if (scene.files[fileId]) return false;
    scene.files[fileId] = file;
    this.markDirty(boardId, scene);
    return true;
  }

  private markDirty(boardId: string, scene: LiveScene) {
    scene.dirty = true;
    if (scene.flushTimer) return;
    scene.flushTimer = setTimeout(() => {
      scene.flushTimer = undefined;
      void this.flush(boardId);
    }, FLUSH_DELAY_MS);
  }

  async flush(boardId: string) {
    const scene = this.scenes.get(boardId);
    if (!scene?.dirty) return;
    scene.dirty = false;
    try {
      await this.prisma.board.update({
        where: { id: boardId },
        data: {
          elements: [
            ...scene.elements.values(),
          ] as unknown as Prisma.InputJsonValue,
          files: scene.files as unknown as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      // Доска могла быть удалена, пока её рисовали, — тогда сохранять некуда
      this.logger.warn(`Доска ${boardId} не сохранилась: ${String(error)}`);
    }
  }

  /**
   * Последний участник вышел: сохранить и выгрузить. Удалённые элементы
   * (Excalidraw помечает их isDeleted, а не стирает) при этом вычищаются —
   * они нужны, только пока доску правят одновременно.
   */
  async release(boardId: string) {
    const scene = this.scenes.get(boardId);
    if (!scene) return;
    if (scene.flushTimer) clearTimeout(scene.flushTimer);
    for (const [id, el] of scene.elements) {
      if (el.isDeleted) {
        scene.elements.delete(id);
        scene.dirty = true;
      }
    }
    await this.flush(boardId);
    // Пока сохраняли, кто-то мог снова открыть доску и порисовать —
    // тогда сцена остаётся в памяти и сохранится по таймеру
    if (!scene.dirty && this.scenes.get(boardId) === scene) {
      this.scenes.delete(boardId);
    }
  }

  /** Доска удалена — забыть её, ничего не сохраняя */
  forget(boardId: string) {
    const scene = this.scenes.get(boardId);
    if (scene?.flushTimer) clearTimeout(scene.flushTimer);
    this.scenes.delete(boardId);
  }

  async onModuleDestroy() {
    await Promise.all([...this.scenes.keys()].map((id) => this.release(id)));
  }
}

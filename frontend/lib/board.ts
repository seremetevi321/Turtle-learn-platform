"use client";

import { api } from "./api";
import { emitWithAck, getNamespaceSocket } from "./chat-socket";

export interface BoardSummary {
  id: string;
  title: string;
  isMain: boolean;
  createdAt?: string;
  updatedAt: string;
}

export interface BoardInfo {
  id: string;
  linkId: string;
  title: string;
  isMain: boolean;
  readOnly: boolean;
  /** Собеседник: ученик для преподавателя, преподаватель для ученика */
  partnerName?: string;
}

export interface BoardFileRef {
  id: string;
  url: string;
  mimeType: string;
}

export interface PaperStyle {
  paper: "plain" | "grid" | "large" | "ruled";
  backgroundColor: string | null;
  gridColor: string | null;
  gridOpacity: number;
}
export interface BoardPaper extends PaperStyle {
  paperRevision: number;
}
export interface BoardJoin extends BoardPaper {
  ok: true;
  readOnly: boolean;
  elements: unknown[];
  files: BoardFileRef[];
}

export interface RemoteCursor {
  userId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  tool: "pointer" | "laser";
}

export const boardsApi = {
  list: (linkId: string) => api.get<BoardSummary[]>("/boards", { params: { linkId } }).then((r) => r.data),
  /** Тетрадь пары (создаётся при первом открытии) */
  main: (linkId: string) =>
    api.get<{ id: string }>("/boards/main", { params: { linkId } }).then((r) => r.data),
  create: (linkId: string, title: string) =>
    api.post<BoardSummary>("/boards", { linkId, title }).then((r) => r.data),
  get: (id: string) => api.get<BoardInfo>(`/boards/${id}`).then((r) => r.data),
  rename: (id: string, title: string) => api.patch(`/boards/${id}`, { title }).then((r) => r.data),
  remove: (id: string) => api.delete(`/boards/${id}`).then((r) => r.data),
};

export const getBoardSocket = () => getNamespaceSocket("/board");

export const boardEmit = <T = { ok: true }>(event: string, payload: unknown) =>
  emitWithAck<T>(event, payload, getBoardSocket());

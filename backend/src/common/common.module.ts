import { Global, Module } from '@nestjs/common';
import { ProfileResolverService } from './profile-resolver.service';
import { OverdueService } from './overdue.service';
import { UploadOwnershipService } from './upload-ownership.service';
import { AccessService } from './access.service';

@Global()
@Module({
  providers: [
    ProfileResolverService,
    OverdueService,
    UploadOwnershipService,
    AccessService,
  ],
  exports: [
    ProfileResolverService,
    OverdueService,
    UploadOwnershipService,
    AccessService,
  ],
})
export class CommonModule {}

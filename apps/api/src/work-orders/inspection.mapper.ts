import type { Prisma } from '@motorops/db';
import type { InspectionItemDto, InspectionPoint } from '@motorops/shared';

/** Points with their photos, for the workshop's screen and for the customer's link. */
export const inspectionItemsInclude = {
  orderBy: { position: 'asc' },
  include: { photos: { select: { id: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] } },
} as const satisfies Prisma.InspectionItemFindManyArgs;

export const toInspectionItem = (i: Prisma.InspectionItemGetPayload<{ include: (typeof inspectionItemsInclude)['include'] }>): InspectionItemDto => ({
  id: i.id,
  point: i.point as InspectionPoint | null,
  name: i.name,
  result: i.result,
  note: i.note,
  photos: i.photos.map((p) => p.id),
});

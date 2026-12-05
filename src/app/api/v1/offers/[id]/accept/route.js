import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import {
  assertVerifiedUser,
  requireAuthenticatedUser,
} from "@/modules/auth/authorization.js";
import { acceptOffer } from "@/modules/offers/offer-selection.service.js";
import {
  requireIdempotencyKey,
  validateUuidParam,
} from "@/modules/offers/offers.validation.js";

export async function POST(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    assertVerifiedUser(user);
    const { id } = await params;
    const idempotencyKey = requireIdempotencyKey(request);
    const result = await acceptOffer(
      user,
      validateUuidParam(id),
      { idempotencyKey },
    );

    return successResponse(result, { requestId });
  });
}

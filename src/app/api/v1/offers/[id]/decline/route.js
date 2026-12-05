import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import {
  assertVerifiedUser,
  requireAuthenticatedUser,
} from "@/modules/auth/authorization.js";
import { declineOffer } from "@/modules/offers/offer-selection.service.js";
import { validateUuidParam } from "@/modules/offers/offers.validation.js";

export async function POST(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    assertVerifiedUser(user);
    const { id } = await params;
    const offer = await declineOffer(user, validateUuidParam(id));

    return successResponse(offer, { requestId });
  });
}

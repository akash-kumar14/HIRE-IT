import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import {
  assertVerifiedUser,
  requireAuthenticatedUser,
} from "@/modules/auth/authorization.js";
import { getOffer, updateOffer } from "@/modules/offers/offers.service.js";
import {
  readJsonBody,
  validateOfferUpdate,
  validateUuidParam,
} from "@/modules/offers/offers.validation.js";

export async function GET(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    const { id } = await params;
    const offer = await getOffer(user, validateUuidParam(id));

    return successResponse(offer, { requestId });
  });
}

export async function PATCH(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    assertVerifiedUser(user);
    const { id } = await params;
    const input = validateOfferUpdate(await readJsonBody(request));
    const offer = await updateOffer(user, validateUuidParam(id), input);

    return successResponse(offer, { requestId });
  });
}

import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import {
  assertVerifiedUser,
  requireAuthenticatedUser,
} from "@/modules/auth/authorization.js";
import {
  createOffer,
  listTaskOffers,
} from "@/modules/offers/offers.service.js";
import {
  readJsonBody,
  validateOfferCreate,
  validateUuidParam,
} from "@/modules/offers/offers.validation.js";

export async function GET(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    const { id } = await params;
    const offers = await listTaskOffers(user, validateUuidParam(id));

    return successResponse(offers, { requestId });
  });
}

export async function POST(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    assertVerifiedUser(user);
    const { id } = await params;
    const input = validateOfferCreate(await readJsonBody(request));
    const offer = await createOffer(user, validateUuidParam(id), input);

    return successResponse(offer, { status: 201, requestId });
  });
}

import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import {
  assertVerifiedUser,
  requireAuthenticatedUser,
} from "@/modules/auth/authorization.js";
import {
  listTaskMessages,
  sendTaskMessage,
} from "@/modules/messaging/messaging.service.js";
import {
  parsePagination,
  readJsonBody,
  validateMessageCreate,
  validateUuidParam,
} from "@/modules/messaging/messaging.validation.js";

export async function GET(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    const { id } = await params;
    const url = new URL(request.url);
    const result = await listTaskMessages(
      user,
      validateUuidParam(id),
      parsePagination(url.searchParams),
    );

    return successResponse(result, { requestId });
  });
}

export async function POST(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    assertVerifiedUser(user);
    const { id } = await params;
    const input = validateMessageCreate(await readJsonBody(request));
    const message = await sendTaskMessage(user, validateUuidParam(id), input);

    return successResponse(message, { status: 201, requestId });
  });
}

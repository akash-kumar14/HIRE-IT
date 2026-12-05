import { handleRequest } from "@/lib/api/handler.js";
import { successResponse } from "@/lib/api/response.js";
import { requireAuthenticatedUser } from "@/modules/auth/authorization.js";
import { getUploadDownloadUrl } from "@/modules/storage/uploads.service.js";
import { validateUuidParam } from "@/modules/storage/uploads.validation.js";

export async function GET(request, { params }) {
  return handleRequest(request, async ({ requestId }) => {
    const { user } = await requireAuthenticatedUser(request);
    const { id } = await params;
    const uploadId = validateUuidParam(id);
    const download = await getUploadDownloadUrl(request, user, uploadId);

    return successResponse(download, { requestId });
  });
}

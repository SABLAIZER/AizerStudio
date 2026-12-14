import { handleAudit, type StudioRequest, type StudioResponse } from '../../server/studioHandlers.js';

export const config = {
  maxDuration: 60,
};

export default async function handler(req: StudioRequest, res: StudioResponse) {
  return handleAudit(req, res);
}

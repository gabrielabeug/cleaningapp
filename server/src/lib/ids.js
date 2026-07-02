import crypto from "node:crypto";

/* Same visual style as the frontend's uid() but with real entropy. */
export const uid = (prefix = "id") =>
  `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(6).toString("base64url")}`;

/* Public report ids are long random tokens: the share URL is the capability. */
export const publicId = () => `pub_${crypto.randomBytes(16).toString("base64url")}`;

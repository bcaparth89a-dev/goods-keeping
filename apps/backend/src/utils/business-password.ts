import { z } from "zod";

export const businessPassword = z.string().min(10).max(128)
  .regex(/\p{L}/u)
  .regex(/[^\p{L}\s]/u);

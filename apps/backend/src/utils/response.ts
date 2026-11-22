import { FastifyReply } from "fastify";

export interface StandardApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  code?: string;
  timestamp: string;
}

export function sendSuccess<T>(
  reply: FastifyReply,
  data?: T,
  message?: string,
  statusCode: number = 200
) {
  const response: StandardApiResponse<T> = {
    success: true,
    data,
    message,
    timestamp: new Date().toISOString(),
  };
  return reply.status(statusCode).send(response);
}

export function sendError(
  reply: FastifyReply,
  message: string,
  statusCode: number = 500,
  code?: string,
  details?: unknown
) {
  const response: StandardApiResponse = {
    success: false,
    error: message,
    code,
    data: details,
    timestamp: new Date().toISOString(),
  };
  return reply.status(statusCode).send(response);
}


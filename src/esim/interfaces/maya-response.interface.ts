// src/esim/interfaces/maya-response.interface.ts
export interface MayaResponse {
  result: number;
  status: number;
  request_id: string;
  message: string;
  developer_message: string;
}

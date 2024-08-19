import { EsimState } from '@prisma/client';

export interface Esim {
  apn: string;
  tag: string;
  uid: string;
  iccid: string;
  state: EsimState;
  auto_apn: number;
  manual_code: string;
  smdp_address: string;
  date_assigned: string;
  network_status: NetworkStatus;
  service_status: string;
  activation_code: string;
  customer_id?: string;
}

export enum NetworkStatus {
  ENABLED = 'ENABLED',
  DISABLED = 'DISABLED',
}

export interface EsimResponse {
  esim: Esim;
  result: number;
  status: number;
  message: string;
  request_id: string;
  developer_message: string;
  esim_region?: string;
}

export interface Esim {
  apn: string;
  tag: string;
  uid: string;
  iccid: string;
  state: string;
  auto_apn: number;
  manual_code: string;
  smdp_address: string;
  date_assigned: string;
  network_status: string;
  service_status: string;
  activation_code: string;
}

export interface EsimResponse {
  esim: Esim;
  result: number;
  status: number;
  message: string;
  request_id: string;
  developer_message: string;
}

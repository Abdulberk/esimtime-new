export interface PlanResponse {
  result: number;
  status: number;
  message: string;
  developer_message?: string;
  plan: Plan;
}

export interface Plan {
  id: string;
  end_time: string;
  start_time: string;
  date_activated: string;
  network_status: string;
  data_quota_bytes: number;
  data_bytes_remaining: number;
  countries_enabled: string[];
}

export type Role = "fan" | "admin";

/** An account as its owner sees it. Other fans only ever see the name. */
export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
}

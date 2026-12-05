/** The signed-in user as returned by `GET /api/v1/users/me`. Height is in metres, goal weight in kg. */
export interface User {
  id: number;
  email: string;
  userName: string | null;
  phoneNumber: string | null;
  height: number | null;
  dateOfBirth: string | null;
  male: boolean | null;
  goalWeight: number | null;
  age: number | null;
}

/** Body of `PUT /api/v1/users/me`; omitted fields are left unchanged. */
export type UserUpdate = Partial<
  Pick<User, 'userName' | 'phoneNumber' | 'height' | 'dateOfBirth' | 'male' | 'goalWeight'>
>;

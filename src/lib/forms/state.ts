export type ActionState = {
  ok?: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

export type FormAction = (previous: ActionState, formData: FormData) => Promise<ActionState>;

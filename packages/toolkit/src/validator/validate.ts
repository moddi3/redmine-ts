export type Validate = (value: unknown) => { valid: true } | { valid: false; message: string };

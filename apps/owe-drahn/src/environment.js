export const prod = import.meta.env.PROD; // instead of process.env.NODE_ENV === "production"
export const debug = !prod;

export const addHours = (date: Date, hours: number) => new Date(date.getTime() + hours * 3_600_000);

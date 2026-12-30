// Dates are Kigali dates (Umuganda days, "today" in the figures) wherever the server runs.
// Imported first by main.ts, before anything reads the time.
process.env.TZ ||= 'Africa/Kigali';

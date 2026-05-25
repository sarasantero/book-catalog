import { createClient } from "@supabase/supabase-js";

const supabaseUrl =
  "https://wmlvvsnsvcnrpbrvaefs.supabase.co";

const supabaseAnonKey =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndtbHZ2c25zdmNucnBicnZhZWZzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk2NjUxODYsImV4cCI6MjA5NTI0MTE4Nn0.lU1bA8tOfZxroF43oiCMm93RhyfDoQGovWW8I6zbWIk";

export const supabase = createClient(
  supabaseUrl,
  supabaseAnonKey
);
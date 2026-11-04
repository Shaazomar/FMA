import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field } from "@/components/forms/form";
import { login } from "@/modules/auth/actions";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  reset: "Your password has been changed. Please sign in.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const query = await searchParams;
  const notice = Object.keys(NOTICES).find((key) => query[key]);
  return (
    <>
      <h1 className="text-lg font-semibold text-primary">Sign in</h1>
      {notice && <p className="mt-3 rounded-md bg-success-soft px-3 py-2 text-sm text-success">{NOTICES[notice]}</p>}
      <ActionForm action={login} submit="Sign in" submitClass="[&_button]:w-full" className="mt-4">
        <Field name="email" label="Email" type="email" autoComplete="email" required />
        <Field name="password" label="Password" type="password" autoComplete="current-password" required />
      </ActionForm>
      <div className="mt-4 flex justify-between gap-3 text-sm">
        <Link href="/forgot-password" className="text-brand hover:underline">Forgot password?</Link>
        <span className="text-right text-muted-foreground">Accounts are by invitation only.</span>
      </div>
    </>
  );
}

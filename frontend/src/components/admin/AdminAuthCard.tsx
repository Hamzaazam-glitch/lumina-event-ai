"use client";

import { useState } from "react";
import { ArrowRight, Lock, Mail, ShieldAlert } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { checkAdminSignup, verifyAdminSession } from "@/lib/api";
import { getSupabaseBrowserClient } from "@/lib/supabase";

interface AdminAuthCardProps {
  onAuthenticated: () => void;
  initialNotice?: string | null;
}

export function AdminAuthCard({ onAuthenticated, initialNotice }: AdminAuthCardProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice ?? null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);

    const normalizedEmail = email.trim();
    try {
      const supabase = getSupabaseBrowserClient();
      if (mode === "login") {
        const { data, error: signInErr } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });
        if (signInErr) throw signInErr;
        const token = data.session?.access_token;
        if (!token) {
          throw new Error("Sign-in did not return an active session token.");
        }
        try {
          await verifyAdminSession(token);
        } catch (authzErr) {
          await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
          throw authzErr;
        }
        onAuthenticated();
      } else {
        await checkAdminSignup(normalizedEmail);

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
        });
        if (signUpErr) throw signUpErr;
        if (data.session?.access_token) {
          try {
            await verifyAdminSession(data.session.access_token);
          } catch (authzErr) {
            await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
            throw authzErr;
          }
          onAuthenticated();
        } else {
          setNotice(
            "Admin account created. Check your inbox to confirm your email, then sign in."
          );
          setMode("login");
        }
      }
    } catch (err) {
      if (
        err instanceof TypeError &&
        /fetch|network/i.test(err.message)
      ) {
        setError(
          "Network error reaching authentication services. If using Supabase on a restricted network or ISP, verify TLS access to *.supabase.co (or enable VPN/WARP) and ensure NEXT_PUBLIC_API_BASE_URL points to your live backend."
        );
      } else {
        setError(err instanceof Error ? err.message : "Authentication failed.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-enter mx-auto w-full max-w-md rounded-2xl border border-white/10 bg-[#111614]/85 p-8 shadow-[0_24px_64px_rgba(0,0,0,0.55)] backdrop-blur-xl">
      <div className="mb-6">
        <div className="mb-4">
          <BrandLogo size="sm" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#f5f2eb]">
          {mode === "login" ? "Sign in to Lumina Studio" : "Register Admin Studio Account"}
        </h1>
        <p className="mt-1.5 text-sm text-[#a8a59c]">
          Upload event albums once and share private access-code search galleries.
        </p>
        {mode === "signup" && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-200">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span>Restricted to pre-approved administrator emails only.</span>
          </p>
        )}
      </div>

      <div className="mb-6 grid grid-cols-2 rounded-xl border border-white/10 bg-black/35 p-1 text-sm font-medium">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setError(null);
          }}
          className={`rounded-lg py-1.5 transition-all ${
            mode === "login"
              ? "bg-white/12 text-white"
              : "text-[#a1a7b8] hover:text-white"
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("signup");
            setError(null);
          }}
          className={`rounded-lg py-1.5 transition-all ${
            mode === "signup"
              ? "bg-white/12 text-white"
              : "text-[#a1a7b8] hover:text-white"
          }`}
        >
          Sign Up
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="admin-email"
            className="mb-1.5 block text-xs font-medium text-zinc-300"
          >
            Email address
          </label>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              id="admin-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="studio@example.com"
              className="w-full rounded-xl border border-white/12 bg-black/35 py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-zinc-500 outline-none transition focus:border-[#e2c792]/60 focus:ring-2 focus:ring-[#e2c792]/20"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="admin-password"
            className="mb-1.5 block text-xs font-medium text-zinc-300"
          >
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              id="admin-password"
              type="password"
              required
              minLength={6}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              className="w-full rounded-xl border border-white/12 bg-black/35 py-2.5 pl-9 pr-3 text-sm text-white placeholder:text-zinc-500 outline-none transition focus:border-[#e2c792]/60 focus:ring-2 focus:ring-[#e2c792]/20"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
          >
            {error}
          </div>
        )}

        {notice && (
          <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            {notice}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#d4af37] px-4 py-2.5 text-sm font-semibold text-[#0a0d0c] transition hover:bg-[#e1c158] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <span>
            {loading
              ? mode === "login"
                ? "Signing in..."
                : "Creating account..."
              : mode === "login"
              ? "Sign In"
              : "Create Account"}
          </span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

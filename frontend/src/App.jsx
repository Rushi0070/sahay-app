"use client";

import dynamic from "next/dynamic";
import React, { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import {
  ArrowRight,
  BrainCircuit,
  Loader2,
  Mail,
  Radar,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Waves,
} from "lucide-react";
import { getSession, onAuthStateChange, signInWithGoogle, signOut } from "./lib/supabase";
import AmbientEffects from "./components/effects/ambient-effects";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./components/ui/card";

const Dashboard = lazy(() => import("./Dashboard"));
const PhysicsFieldCanvas = dynamic(
  () => import("./components/effects/physics-field-canvas"),
  { ssr: false },
);

const LANDING_FEATURES = [
  {
    icon: Users,
    title: "Crew-first workflow",
    detail:
      "Stay in sync with friends through shared focus loops, accountability cues, and visible progress.",
  },
  {
    icon: BrainCircuit,
    title: "Signal over noise",
    detail:
      "Turn raw inbox events into meaningful stage updates so everyone knows what to improve next.",
  },
  {
    icon: Radar,
    title: "Live mission board",
    detail:
      "Track interviews, offers, and prep consistency in one command center designed for momentum.",
  },
];

const LANDING_PROCESS = [
  {
    label: "01",
    title: "Connect",
    detail: "Authenticate with Gmail and start importing application signals instantly.",
  },
  {
    label: "02",
    title: "Organize",
    detail: "Auto-map your opportunities into stage-based boards and activity panels.",
  },
  {
    label: "03",
    title: "Compete",
    detail: "Push daily goals with your crew and compound consistency each week.",
  },
];

function useAuth() {
  const [user, setUser] = useState(null);
  const [providerToken, setProviderToken] = useState(null);
  const [providerRefreshToken, setProviderRefreshToken] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      setLoading(false);
      console.warn("Auth session check timed out. Supabase may be paused or unreachable.");
    }, 6000);

    const clearTimeoutIfNeeded = () => {
      if (!timedOut) {
        clearTimeout(timeoutId);
      }
    };

    getSession()
      .then((session) => {
        clearTimeoutIfNeeded();
        setUser(session?.user ?? null);
        setProviderToken(session?.provider_token ?? null);
        setProviderRefreshToken(session?.provider_refresh_token ?? null);
        setLoading(false);
      })
      .catch((error) => {
        clearTimeoutIfNeeded();
        console.error("Error getting session:", error);
        setLoading(false);
      });

    const {
      data: { subscription },
    } = onAuthStateChange((_event, session) => {
      clearTimeoutIfNeeded();
      setUser(session?.user ?? null);
      setProviderToken(session?.provider_token ?? null);
      if (session?.provider_refresh_token) {
        setProviderRefreshToken(session.provider_refresh_token);
      }
      setLoading(false);
    });

    return () => {
      clearTimeout(timeoutId);
      subscription.unsubscribe();
    };
  }, []);

  return { user, providerToken, providerRefreshToken, loading };
}

function LayeredScene({ children }) {
  return (
    <div className="app-shell">
      <PhysicsFieldCanvas />
      <AmbientEffects />
      <div className="layer-ui">{children}</div>
    </div>
  );
}

function LoadingScreen({ label = "Loading command center..." }) {
  return (
    <div className="min-h-screen px-6 py-10">
      <div className="mx-auto mt-24 w-full max-w-lg rounded-2xl glass-panel p-9 text-center">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-blue-300" />
        <p className="mt-4 text-sm text-slate-200">{label}</p>
        <p className="mt-2 text-xs text-slate-500">
          If this is slow, your auth service may still be warming up.
        </p>
      </div>
    </div>
  );
}

function LandingPage({ onGoogleSignIn, loading }) {
  const scopeRef = useRef(null);

  useLayoutEffect(() => {
    if (!scopeRef.current) return undefined;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return undefined;

    const ctx = gsap.context(() => {
      const timeline = gsap.timeline({ defaults: { ease: "power3.out" } });

      timeline
        .from("[data-anim='nav']", { y: -20, opacity: 0, duration: 0.72 })
        .from("[data-anim='hero-pill']", { y: 14, opacity: 0, duration: 0.52 }, "-=0.3")
        .from(
          "[data-anim='hero-line']",
          { y: 42, opacity: 0, duration: 0.72, stagger: 0.11 },
          "-=0.26",
        )
        .from("[data-anim='hero-copy']", { y: 16, opacity: 0, duration: 0.58 }, "-=0.28")
        .from("[data-anim='hero-cta']", { y: 16, opacity: 0, duration: 0.58 }, "-=0.32")
        .from(
          "[data-anim='hero-stat']",
          { y: 24, opacity: 0, duration: 0.52, stagger: 0.08 },
          "-=0.34",
        )
        .from("[data-anim='hero-panel']", { x: 20, opacity: 0, duration: 0.74 }, "-=0.6")
        .from(
          "[data-anim='feature-card']",
          { y: 24, opacity: 0, duration: 0.6, stagger: 0.1 },
          "-=0.44",
        )
        .from(
          "[data-anim='process-step']",
          { scale: 0.96, opacity: 0, duration: 0.5, stagger: 0.08 },
          "-=0.26",
        )
        .from("[data-anim='final-card']", { y: 20, opacity: 0, duration: 0.54 }, "-=0.32");
    }, scopeRef);

    return () => ctx.revert();
  }, []);

  return (
    <div ref={scopeRef} className="min-h-screen px-4 py-4 sm:px-6 lg:px-10">
      <header
        data-anim="nav"
        className="mx-auto flex w-full max-w-7xl items-center justify-between rounded-2xl glass-panel px-4 py-3 sm:px-5"
      >
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-blue-300/45 bg-blue-500/20">
            <Waves className="h-5 w-5 text-blue-100" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-slate-500">SyncApply</p>
            <p className="text-sm font-semibold text-slate-100">Crew Command Center</p>
          </div>
        </div>

        <Button onClick={onGoogleSignIn} disabled={loading} className="h-10 px-4">
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Connecting...
            </>
          ) : (
            <>
              <Mail className="h-4 w-4" />
              Join with Google
            </>
          )}
        </Button>
      </header>

      <main className="mx-auto mt-4 w-full max-w-7xl space-y-4">
        <section className="relative overflow-hidden rounded-[1.8rem] glass-panel-strong px-6 py-8 sm:px-10 sm:py-10 lg:py-12">
          <div className="dashboard-wave pointer-events-none" />
          <div className="relative z-10 grid gap-8 lg:grid-cols-[1.1fr_1fr]">
            <div className="max-w-2xl">
              <Badge data-anim="hero-pill" className="mb-4" variant="cyan">
                <Sparkles className="h-3 w-3" />
                future-ready collaboration
              </Badge>
              <h1 className="hero-display text-[2.5rem] text-slate-50 sm:text-[3.3rem] lg:text-[4.5rem]">
                <span data-anim="hero-line" className="block">
                  Make your
                </span>
                <span data-anim="hero-line" className="block text-gradient-blue">
                  crew productivity
                </span>
                <span data-anim="hero-line" className="block">
                  feel alive.
                </span>
              </h1>
              <p data-anim="hero-copy" className="mt-4 max-w-xl text-base leading-relaxed text-muted-ui">
                A premium social productivity experience where your friend circle tracks preparation,
                applications, and execution in one intelligent visual system.
              </p>
              <div data-anim="hero-cta" className="mt-6 flex flex-wrap gap-3">
                <Button onClick={onGoogleSignIn} disabled={loading} size="lg">
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Connecting...
                    </>
                  ) : (
                    <>
                      Start your command center
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
                <Button variant="secondary" size="lg">
                  <ShieldCheck className="h-4 w-4" />
                  Privacy-first architecture
                </Button>
              </div>
            </div>

            <div
              data-anim="hero-panel"
              className="relative rounded-2xl border border-blue-300/20 bg-slate-950/45 p-5"
            >
              <span className="vertical-tag absolute right-2 top-2 hidden md:block">
                system state
              </span>
              <div className="grid gap-3 sm:grid-cols-2">
                <div data-anim="hero-stat" className="rounded-xl border border-slate-700/55 bg-slate-900/70 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Flow mode</p>
                  <p className="mt-1 text-2xl font-semibold text-cyan-200">Active</p>
                </div>
                <div data-anim="hero-stat" className="rounded-xl border border-slate-700/55 bg-slate-900/70 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Crew sync</p>
                  <p className="mt-1 text-2xl font-semibold text-blue-200">92%</p>
                </div>
                <div data-anim="hero-stat" className="rounded-xl border border-slate-700/55 bg-slate-900/70 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Weekly goals</p>
                  <p className="mt-1 text-2xl font-semibold text-lime-200">14 / 18</p>
                </div>
                <div data-anim="hero-stat" className="rounded-xl border border-slate-700/55 bg-slate-900/70 p-4">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Signal quality</p>
                  <p className="mt-1 text-2xl font-semibold text-violet-200">High</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          {LANDING_FEATURES.map((feature) => (
            <Card
              key={feature.title}
              data-anim="feature-card"
              className="glow-border bg-slate-950/60 transition-transform duration-300 hover:-translate-y-1"
            >
              <CardHeader>
                <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-blue-300/35 bg-blue-500/14">
                  <feature.icon className="h-5 w-5 text-blue-100" />
                </div>
                <CardTitle>{feature.title}</CardTitle>
                <CardDescription>{feature.detail}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </section>

        <section className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <Card className="bg-slate-950/62">
            <CardHeader>
              <Badge variant="muted" className="w-fit">
                <Target className="h-3 w-3" />
                build loop
              </Badge>
              <CardTitle className="mt-3 text-2xl">How the experience works</CardTitle>
              <CardDescription>
                A practical loop designed for consistency: connect data, focus deeply, and execute
                with your team.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-3">
                {LANDING_PROCESS.map((step) => (
                  <div
                    key={step.label}
                    data-anim="process-step"
                    className="rounded-xl border border-slate-700/55 bg-slate-900/70 p-4"
                  >
                    <p className="font-mono-ui text-xs text-blue-300">{step.label}</p>
                    <p className="mt-2 text-lg font-semibold text-slate-100">{step.title}</p>
                    <p className="mt-2 text-sm text-slate-400">{step.detail}</p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card data-anim="final-card" className="bg-slate-950/62">
            <CardHeader>
              <Badge variant="green" className="w-fit">
                <Users className="h-3 w-3" />
                built for teams of friends
              </Badge>
              <CardTitle className="mt-3 text-2xl">Ready to turn effort into outcomes?</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-slate-400">
                Connect your account, invite your crew, and make your interview prep ecosystem feel
                like a premium product.
              </p>
              <Button onClick={onGoogleSignIn} disabled={loading} size="lg" className="w-full">
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Connecting...
                  </>
                ) : (
                  <>
                    Continue with Google
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  );
}

export default function App() {
  const { user, providerToken, providerRefreshToken, loading: authLoading } = useAuth();
  const [signInLoading, setSignInLoading] = useState(false);

  const handleGoogleSignIn = async () => {
    setSignInLoading(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      console.error("Sign in error:", error);
    } finally {
      setSignInLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      console.error("Sign out error:", error);
    }
  };

  if (authLoading) {
    return (
      <LayeredScene>
        <LoadingScreen />
      </LayeredScene>
    );
  }

  if (user) {
    return (
      <LayeredScene>
        <Suspense fallback={<LoadingScreen label="Launching dashboard..." />}>
          <Dashboard
            user={user}
            providerToken={providerToken}
            providerRefreshToken={providerRefreshToken}
            onSignOut={handleSignOut}
          />
        </Suspense>
      </LayeredScene>
    );
  }

  return (
    <LayeredScene>
      <LandingPage onGoogleSignIn={handleGoogleSignIn} loading={signInLoading} />
    </LayeredScene>
  );
}

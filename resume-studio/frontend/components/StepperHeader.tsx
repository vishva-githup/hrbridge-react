"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { UI_SPRING } from "@/lib/motion";

import { api, bindWorkspaceToUser, getToken, setToken, type User } from "@/lib/api";
import { Icon } from "@/components/Icon";

/** House spring lives in lib/motion so every surface settles the same way. */
const STAGGER_SPRING = { type: "spring", bounce: 0, duration: 0.45 } as const;

const SECTIONS = [
  { href: "/dashboard", label: "My resumes" },
  { href: "/score", label: "Score" },
  { href: "/jobs", label: "Jobs" },
  { href: "/interview", label: "Interview" },
  { href: "/community", label: "Stories" },
  { href: "/tracker", label: "Tracker" },
];

/**
 * Floating island nav: logo, section tabs, auth. The old Build dropdown
 * (Resumes, Edit, Design with locks) is gone: Edit and Design live one
 * click away inside the pages themselves, and the dashboard tab already
 * goes home — a menu duplicating them was pure chrome.
 */
export function StepperHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const accountWrapRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    let active = true;
    const id = requestAnimationFrame(() => {
      if (!getToken()) {
        setUser(null);
        return;
      }
      // A 401 here means the session is gone server-side: drop the token
      // too, so no surface can disagree about signed-in state again.
      void api.auth.me().then((u) => {
        if (!active) return;
        // Bind before any account surface reads browser state. Legacy keys
        // become mirrors for this user only; other users' namespaces stay hidden.
        bindWorkspaceToUser(u.id);
        setUser(u);
      }).catch((err: unknown) => {
        if (!active) return;
        setUser(null);
        // Only a dead token clears. A transient failure must not sign the
        // user out of the header (or lose their session) on a network blip.
        const msg = err instanceof Error ? err.message : "";
        if (/sign in|unauthorized|401|403/i.test(msg)) setToken("");
      });
    });
    return () => {
      active = false;
      cancelAnimationFrame(id);
    };
  }, [pathname]);

  // Settings name/email changes dispatch this so the header identity updates
  // immediately instead of lingering until the next navigation.
  useEffect(() => {
    const onChanged = () => {
      if (!getToken()) return;
      void api.auth.me().then((u) => setUser(u)).catch(() => undefined);
    };
    window.addEventListener("hrbridge:user-changed", onChanged);
    return () => window.removeEventListener("hrbridge:user-changed", onChanged);
  }, []);

  const signOut = async () => {
    let serverEnded = true;
    try {
      await api.auth.logout();
    } catch {
      serverEnded = false;
    }
    // Clearing the token also hides this account's working/device/tracker/
    // editor mirrors. The namespaced work is preserved for the next sign-in.
    setToken("");
    setUser(null);
    if (!serverEnded) {
      window.alert("Signed out on this device. The server could not be reached to end the session there; other signed-in devices stay signed in.");
    }
    router.push("/");
  };

  // Auth is read at render (never stored from an effect): signed-out and
  // pre-hydration states both render locked, so server and client agree.
  const authed = ready && (user !== null || Boolean(getToken()));

  const closeMenu = () => setOpen(false);

  // Route changes dismiss every menu and re-read honest progress — no stale
  // open state after navigation.
  // (rAF, not sync setState: the lint rule bans setState in effect bodies.)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setOpen(false);
      setAccountOpen(false);
    });
    return () => cancelAnimationFrame(id);
  }, [pathname]);

  // Account menu: same contract — click-outside closes, Escape closes and
  // returns focus to the name button.
  useEffect(() => {
    if (!accountOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (accountWrapRef.current && !accountWrapRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAccountOpen(false);
        accountButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [accountOpen]);

  // Mobile overlay: Escape closes and returns focus to the hamburger.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        burgerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    document.documentElement.style.overflow = open ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  const sectionActive = (href: string) =>
    href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);

  return (
    <>
      <div className="no-print mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6">
        <header
          className="safe-top sticky z-40 rounded-full px-3 py-2 backdrop-blur-2xl sm:px-4"
          style={{
            background: "var(--gradient-brand)",
            boxShadow:
              "inset 0 1px 0 rgb(255 255 255 / 0.25), inset 0 0 0 1px rgb(0 0 0 / 0.2), 0 24px 48px -24px rgb(4 90 180 / 0.55)",
          }}
        >
          <nav aria-label="Primary" className="flex items-center gap-1">
            <Link
              href="/"
              aria-label="HRBridge Studio home"
              className="mr-1 flex shrink-0 items-center gap-2.5 rounded-full py-1 pr-3 pl-1 font-[family-name:var(--font-display)] text-lg font-semibold tracking-tight text-white"
            >
              {/* The mark is drawn, not typed: a letter in the DOM would
                  become part of the link's visible text, and the link's
                  accessible name has to contain that text. */}
              <span
                aria-hidden="true"
                className="flex h-9 w-9 items-center justify-center rounded-full"
                style={{
                  background: "#ffffff",
                  boxShadow: "inset 0 0 0 2px rgb(255 255 255 / 0.4), 0 2px 8px rgb(0 0 0 / 0.3)",
                }}
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" focusable="false">
                  <path
                    d="M7 4v16M17 4v16M7 12h10"
                    stroke="var(--color-pine-deep)"
                    strokeWidth="2.8"
                    strokeLinecap="square"
                  />
                </svg>
              </span>
              <span className="hidden md:inline">
                HRBridge<span className="font-normal text-white/70"> Studio</span>
              </span>
            </Link>

            <div className={authed ? "ml-auto hidden items-center gap-1 lg:flex" : "hidden"} aria-hidden={!authed}>
              {SECTIONS.map((section) => {
                const current = sectionActive(section.href);
                return (
                  <Link
                    key={section.href}
                    href={section.href}
                    aria-current={current ? "page" : undefined}
                    className={`rounded-full px-3 py-2 text-[12.5px] font-semibold transition-colors ${current ? "bg-white text-[var(--color-pine-deep)]" : "text-white/85 hover:bg-white/10 hover:text-white"}`}
                    style={
                      current
                        ? {
                            background: "#ffffff",
                            color: "var(--color-pine-deep)",
                            boxShadow: "inset 0 1px 1px rgb(255 255 255 / 0.25), 0 10px 20px -12px rgb(0 0 0 / 0.35)",
                          }
                        : undefined
                    }
                  >
                    {section.label}
                  </Link>
                );
              })}
            </div>

            <div className="ml-auto hidden items-center gap-2 lg:flex">
              {user ? (
                <div ref={accountWrapRef} className="relative">
                  <button
                    ref={accountButtonRef}
                    type="button"
                    onClick={() => setAccountOpen((v) => !v)}
                    aria-expanded={accountOpen}
                    aria-haspopup="menu"
                    aria-label={`${user.name || user.email}: account menu`}
                    title={user.email}
                    className="flex min-h-[44px] max-w-36 items-center gap-1.5 truncate rounded-full px-3 py-1.5 text-xs font-semibold text-white/90 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <span className="truncate">{user.name}</span>
                    <motion.span
                      aria-hidden="true"
                      className="inline-block shrink-0"
                      animate={{ rotate: accountOpen ? 180 : 0 }}
                      transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
                    >
                      <Icon name="arrow_downward" />
                    </motion.span>
                  </button>
                  <AnimatePresence>
                    {accountOpen ? (
                      <motion.div
                        key="account-menu"
                        role="menu"
                        aria-label="Account"
                        className="absolute right-0 z-50 mt-2 w-52 origin-top-right rounded-2xl p-2"
                        style={{ background: "var(--color-card)", boxShadow: "inset 0 0 0 1px rgb(30 41 59 / 0.1), 0 24px 48px -20px rgb(30 41 59 / 0.4)", transformOrigin: "top right" }}
                        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
                        animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
                        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
                        transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
                      >
                        <Link href="/profile" role="menuitem" onClick={() => setAccountOpen(false)} className="menu-hover group flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                          <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-x-0.5"><Icon name="arrow_forward" /></span>
                          Career profile
                        </Link>
                        <Link href="/settings" role="menuitem" onClick={() => setAccountOpen(false)} className="menu-hover group flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                          <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-x-0.5"><Icon name="arrow_forward" /></span>
                          Settings
                        </Link>
                        {user.is_admin ? (
                          <Link href="/admin" role="menuitem" onClick={() => setAccountOpen(false)} className="menu-hover group flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                            <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-x-0.5"><Icon name="arrow_forward" /></span>
                            Admin portal
                          </Link>
                        ) : null}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => { setAccountOpen(false); signOut(); }}
                          className="menu-hover group flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-semibold"
                          style={{ color: "var(--color-ink)" }}
                        >
                          <span aria-hidden="true" className="inline-block transition-transform group-hover:translate-x-0.5"><Icon name="arrow_forward" /></span>
                          Sign out
                        </button>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>
              ) : (
                <>
                  <Link href="/login" className="inline-flex min-h-[44px] items-center rounded-full px-3 py-1.5 text-xs font-semibold text-white/90 transition-colors hover:text-white">
                    Sign in
                  </Link>
                  <Link
                    href="/signup"
                    className="group flex min-h-[44px] items-center gap-2 rounded-full bg-white py-1 pr-1 pl-4 text-xs font-semibold text-[var(--color-pine-deep)] shadow-sm"
                  >
                    Sign up free
                    <span className="btn-orb text-sm" style={{ width: "1.75rem", height: "1.75rem" }} aria-hidden="true"><Icon name="north_east" /></span>
                  </Link>
                </>
              )}
            </div>

            <button
              ref={burgerRef}
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label={open ? "Close menu" : "Open menu"}
              className="ml-auto flex h-11 w-11 items-center justify-center rounded-full lg:hidden"
              style={{ background: "#ffffff", boxShadow: "inset 0 0 0 1px rgb(0 0 0 / 0.15), 0 4px 12px rgb(0 0 0 / 0.25)" }}
            >
              <span className="relative block h-3.5 w-5" aria-hidden="true">
                <motion.span
                  className="absolute top-0 left-0 h-[2px] w-full rounded-full"
                  style={{ background: "var(--color-pine-deep)" }}
                  animate={open ? { y: 7, rotate: 45 } : { y: 0, rotate: 0 }}
                  transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
                />
                <motion.span
                  className="absolute bottom-0 left-0 h-[2px] w-full rounded-full"
                  style={{ background: "var(--color-pine-deep)" }}
                  animate={open ? { y: -7, rotate: -45 } : { y: 0, rotate: 0 }}
                  transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
                />
              </span>
            </button>
          </nav>
        </header>
      </div>

      <AnimatePresence>
        {open ? (
          <motion.div
            key="mobile-menu"
            role="dialog"
            aria-label="Site menu"
            aria-hidden={!open}
            className="no-print fixed inset-0 z-40 backdrop-blur-3xl lg:hidden"
            style={{ background: "rgb(246 243 236 / 0.92)", transformOrigin: "top center" }}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, filter: "blur(8px)" }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, filter: "blur(8px)" }}
            transition={reduceMotion ? { duration: 0.15 } : UI_SPRING}
          >
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events -- scrim dismiss is pointer-only by design (WAI-APG: the overlay itself is never in the tab sequence); keyboard users close with Escape, which also returns focus (see the keydown effect above). */}
            <div
              className="flex h-full flex-col overflow-y-auto overscroll-contain px-6 pt-[max(6rem,calc(6rem+env(safe-area-inset-top,0px)))] pb-[max(2.5rem,calc(2.5rem+env(safe-area-inset-bottom,0px)))]"
              onClick={(e) => {
                // Tapping the scrim between links dismisses the menu.
                if (!(e.target as HTMLElement).closest("a,button")) closeMenu();
              }}
            >
              <motion.ol
                className="space-y-1"
                initial="hidden"
                animate="visible"
                exit="hidden"
                variants={{
                  visible: { transition: { staggerChildren: 0.045, delayChildren: 0.08 } },
                  hidden: { transition: { staggerChildren: 0.03, staggerDirection: -1 } },
                }}
              >
                {SECTIONS.map((section) => {
                  const current = sectionActive(section.href);
                  return (
                    <motion.li
                      key={section.href}
                      variants={{ hidden: { opacity: 0, y: 48 }, visible: { opacity: 1, y: 0 } }}
                      transition={reduceMotion ? { duration: 0.15 } : STAGGER_SPRING}
                    >
                      <Link
                        href={section.href}
                        aria-current={current ? "page" : undefined}
                        onClick={closeMenu}
                        className="flex items-baseline gap-3 rounded-2xl px-2 py-1.5 font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight"
                        style={{ color: current ? "var(--color-pine-deep)" : "var(--color-ink)" }}
                      >
                        <span className="text-sm font-normal text-[var(--color-muted)] tabular-nums">···</span>
                        {section.label}
                      </Link>
                    </motion.li>
                  );
                })}
              </motion.ol>
              <motion.div
                className="mt-auto flex items-center gap-3 pt-10"
                initial="hidden"
                animate="visible"
                exit="hidden"
                variants={{
                  hidden: { opacity: 0, y: 32 },
                  visible: { opacity: 1, y: 0 },
                }}
                transition={reduceMotion ? { duration: 0.15, delay: 0.2 } : { ...STAGGER_SPRING, delay: 0.28 }}
              >
                {user ? (
                  <>
                    <span className="text-sm font-semibold" title={user.email}>{user.name}</span>
                    <Link href="/profile" onClick={closeMenu} className="btn-secondary px-5 py-2.5 text-sm">Profile</Link>
                    <Link href="/settings" onClick={closeMenu} className="btn-secondary px-5 py-2.5 text-sm">Settings</Link>
                    <button onClick={() => { signOut(); closeMenu(); }} className="btn-secondary px-5 py-2.5 text-sm">Sign out</button>
                  </>
                ) : (
                  <>
                    <Link href="/login" tabIndex={open ? 0 : -1} onClick={closeMenu} className="btn-secondary px-5 py-2.5 text-sm">Sign in</Link>
                    <Link href="/signup" tabIndex={open ? 0 : -1} onClick={closeMenu} className="btn-primary px-5 py-2.5 text-sm">Sign up free</Link>
                  </>
                )}
              </motion.div>
              {user?.is_admin ? (
                <div className="mt-4 flex items-center gap-4 text-xs font-semibold text-[var(--color-muted)]">
                  <Link href="/admin" onClick={closeMenu}>Admin portal</Link>
                  <Link href="/settings" onClick={closeMenu}>Settings</Link>
                </div>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

import { useEffect, useRef, useState } from "react";
import { App as KApp } from "konsta/react";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { BadgeCheck, BookOpen, Gift, House, LogOut, MessageCircleQuestion, RefreshCw, Truck } from "lucide-react";
import { API, call, type Look, type Points, type Session, type Tier } from "./api";
import { DropMark } from "./art";
import { startPush } from "./push";
import { clearToken, loadToken, saveToken } from "./session";
import { applyBrand } from "./theme";
import { t } from "./text/en";
import { Login } from "./screens/Login";
import { HomeScreen, type Leftover } from "./screens/Home";
import { DeliveriesScreen, type Delivery } from "./screens/Deliveries";
import { ProfileScreen } from "./screens/Profile";
import { ReturnScreen } from "./screens/Return";
import { PaymentsScreen } from "./screens/Payments";
import { StatementScreen } from "./screens/Statement";
import { PointsScreen } from "./screens/Points";
import { PollsScreen } from "./screens/Polls";
import { OrderScreen } from "./screens/Order";
import { CertificatesScreen } from "./screens/Certificates";

/**
 * Standard: Home, Points, Polls. Elite (C3, 0.7): Home, Deliveries, Ledger (id "payments"), Certificates, Polls; Statement
 * and leftover Points are opened from them. The Order screen (0.7, both) is opened from Home.
 */
type Tab = "home" | "points" | "polls" | "deliveries" | "payments" | "statement" | "certificates" | "order" | "profile" | "return";

export default function App() {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [look, setLook] = useState<Look | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [refresh, setRefresh] = useState(0);
  const [logoOk, setLogoOk] = useState(true);
  // what the server says this shop is; checked again on every Elite request, so a shop made Standard loses it at once
  const [tier, setTier] = useState<Tier>("standard");
  const [leftover, setLeftover] = useState<Leftover>(null);
  const [again, setAgain] = useState(false);
  const [reporting, setReporting] = useState<Delivery | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void loadToken().then(setToken);
    void call<Look>("/api/app/v1/look").then((r) => {
      if (!r.ok) return;
      setLook(r.data);
      applyBrand(r.data.brand_color);
    });
  }, []);

  // Android back button: another tab → Home; Home → leave the app
  const tabRef = useRef(tab);
  tabRef.current = tab;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const h = CapApp.addListener("backButton", () => (tabRef.current !== "home" ? setTab("home") : CapApp.exitApp()));
    const r = CapApp.addListener("resume", () => setRefresh((n) => n + 1));
    return () => {
      void h.then((x) => x.remove());
      void r.then((x) => x.remove());
    };
  }, []);

  // pushes for this login: asks once, signs the phone up; a tapped push opens its tab
  useEffect(() => (token ? startPush(token, setTab) : undefined), [token]);

  // Standard or Elite, again after Refresh / coming back to the app; Elite: points left from before
  useEffect(() => {
    if (!token) return;
    void call<Session>("/api/app/v1/session", { token }).then(async (r) => {
      if (!r.ok) return;
      const next = r.data.tier === "elite" ? "elite" : "standard";
      setTier(next);
      if (next !== "elite") return setLeftover(null);
      const p = await call<Points>("/api/app/v1/points", { token });
      setLeftover(p.ok && (p.data.balance > 0 || p.data.open_request) ? { balance: p.data.balance, ends_on: p.data.ends_on } : null);
    });
  }, [token, refresh]);

  // a new tab starts at its top
  // (braces: newer web views return a Promise from scrollTo, and React would call it as the clean-up → crash)
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [tab]);

  const ended = () => {
    void clearToken();
    setToken(null);
    setTab("home");
    setTier("standard");
    setLeftover(null);
  };
  const logout = async () => {
    if (token) await call("/api/app/v1/logout", { token, body: {} });
    ended();
  };

  if (token === undefined) return <KApp theme="material" safeAreas />;
  if (!token)
    return (
      <KApp theme="material" safeAreas>
        <div className="h-full overflow-y-auto">
          <Login
            look={look}
            onIn={async (tk, newShop) => {
              await saveToken(tk);
              setToken(tk);
              // 0.9: a new shop is in at once; its profile is asked first (it can say Later)
              setTab(newShop ? "profile" : "home");
            }}
          />
        </div>
      </KApp>
    );

  const tabs: { id: Tab; label: string; Icon: typeof House }[] =
    tier === "elite"
      ? [
          { id: "home", label: t.tabs.home, Icon: House },
          { id: "deliveries", label: t.tabs.deliveries, Icon: Truck },
          { id: "payments", label: t.tabs.payments, Icon: BookOpen },
          { id: "certificates", label: t.tabs.certificates, Icon: BadgeCheck },
          { id: "polls", label: t.tabs.polls, Icon: MessageCircleQuestion },
        ]
      : [
          { id: "home", label: t.tabs.home, Icon: House },
          { id: "points", label: t.tabs.points, Icon: Gift },
          { id: "polls", label: t.tabs.polls, Icon: MessageCircleQuestion },
        ];
  // a Standard shop never sees the Elite screens (the server refuses them too)
  const shown: Tab = (tier !== "elite" && (tab === "deliveries" || tab === "payments" || tab === "statement" || tab === "certificates" || tab === "return")) || (tab === "return" && !reporting) ? "home" : tab;
  const nav = { deliveries: () => setTab("deliveries"), payments: () => setTab("payments"), statement: () => setTab("statement") };
  const goOrder = (a: boolean) => {
    setAgain(a);
    setTab("order");
  };
  const iconBtn = "flex h-11 w-11 items-center justify-center rounded-full active:bg-white/15";
  return (
    <KApp theme="material" safeAreas>
      <div className="flex h-full flex-col bg-page">
        <header className="flex shrink-0 items-center justify-between bg-brand pt-[env(safe-area-inset-top)] pr-3 pl-5 text-on-brand">
          <div className="flex h-16 items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-white">
              {look?.has_logo && logoOk ? <img src={`${API}/api/app/v1/logo`} alt="" className="h-full w-full object-contain" onError={() => setLogoOk(false)} /> : <DropMark />}
            </span>
            <span className="font-display text-2xl font-extrabold">{t.app}</span>
          </div>
          <div className="flex gap-1">
            <button type="button" className={iconBtn} onClick={() => setRefresh((n) => n + 1)} aria-label={t.common.refresh}>
              <RefreshCw className="h-[22px] w-[22px]" aria-hidden />
            </button>
            <button type="button" className={iconBtn} onClick={logout} aria-label={t.common.logout}>
              <LogOut className="h-[22px] w-[22px]" aria-hidden />
            </button>
          </div>
        </header>

        <main ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
          {shown === "home" && <HomeScreen key={`h${refresh}${tier}`} token={token} onEnded={ended} goPoints={() => setTab("points")} nav={nav} leftover={leftover} goOrder={goOrder} goProfile={() => setTab("profile")} />}
          {shown === "points" && <PointsScreen key={`p${refresh}`} token={token} onEnded={ended} />}
          {shown === "polls" && <PollsScreen key={`q${refresh}`} token={token} onEnded={ended} />}
          {shown === "deliveries" && <DeliveriesScreen key={`d${refresh}`} token={token} onEnded={ended} report={(d) => (setReporting(d), setTab("return"))} />}
          {shown === "return" && reporting && <ReturnScreen key={`r${refresh}`} token={token} onEnded={ended} delivery={reporting} back={() => (setReporting(null), setTab("deliveries"))} />}
          {shown === "profile" && <ProfileScreen key={`f${refresh}`} token={token} onEnded={ended} back={() => setTab("home")} />}
          {shown === "payments" && <PaymentsScreen key={`y${refresh}`} token={token} onEnded={ended} goStatement={nav.statement} />}
          {shown === "certificates" && <CertificatesScreen key={`c${refresh}`} token={token} onEnded={ended} />}
          {shown === "order" && <OrderScreen key={`o${refresh}${again}`} token={token} onEnded={ended} back={() => setTab("home")} again={again} support={look?.support ?? null} />}
          {shown === "statement" && <StatementScreen key={`s${refresh}`} token={token} onEnded={ended} back={() => setTab("home")} plant={look?.name ?? t.app} />}
        </main>

        <nav aria-label={t.app} className={`grid shrink-0 ${tabs.length === 5 ? "grid-cols-5" : tabs.length === 4 ? "grid-cols-4" : "grid-cols-3"} border-t border-line bg-white px-1 pt-2 pb-[max(14px,env(safe-area-inset-bottom))]`}>
          {tabs.map(({ id, label, Icon }) => {
            const on = shown === id;
            return (
              <button key={id} type="button" onClick={() => setTab(id)} aria-current={on ? "page" : undefined} className={`flex min-w-0 flex-col items-center gap-1 ${tabs.length === 5 ? "text-[12px]" : "text-[13px]"} ${on ? "font-bold text-link" : "font-semibold text-muted"}`}>
                <span className={`flex h-8 w-14 items-center justify-center rounded-full ${on ? "bg-soft" : ""}`}>
                  <Icon className="h-[22px] w-[22px]" aria-hidden />
                </span>
                {label}
              </button>
            );
          })}
        </nav>
      </div>
    </KApp>
  );
}

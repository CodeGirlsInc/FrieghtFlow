import Link from "next/link";

const SHIPPER_FEATURES = [
  {
    icon: "⚡",
    title: "Post in 2 minutes",
    body: "Fill one form. Reach thousands of carriers instantly.",
  },
  {
    icon: "🔒",
    title: "Escrow protection",
    body: "Your payment is locked until you confirm safe delivery.",
  },
  {
    icon: "📄",
    title: "Tamper-proof docs",
    body: "Bill of lading and delivery proofs stored on-chain.",
  },
  {
    icon: "📍",
    title: "Live status updates",
    body: "Know exactly where your cargo is at every stage.",
  },
];

const CARRIER_FEATURES = [
  {
    icon: "🌍",
    title: "Loads near you",
    body: "Filter marketplace by route, weight, and payout.",
  },
  {
    icon: "💳",
    title: "Fast payments",
    body: "Funds release the moment shipper confirms delivery.",
  },
  {
    icon: "⭐",
    title: "Build your reputation",
    body: "On-chain reputation score follows you across the platform.",
  },
  {
    icon: "🛡️",
    title: "No hidden fees",
    body: "See the full payout before you accept any job.",
  },
];

export default function Audiences() {
  return (
    <section className="py-24 px-6 bg-muted/30">
      <div className="mx-auto max-w-6xl">
        <div className="text-center mb-16">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground mb-3">
            Built for both sides
          </p>
          <h2 className="text-4xl md:text-5xl font-black text-foreground tracking-tight">
            Whether you send it
            <br className="hidden sm:block" /> or drive it.
          </h2>
        </div>

        <div className="grid lg:grid-cols-2 gap-8">
          {/* Shippers card */}
          <div className="relative bg-[#0a0a0a] rounded-3xl overflow-hidden p-8 md:p-10">
            <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
            <div className="relative z-10">
              <div className="inline-flex items-center gap-2 bg-white/10 rounded-full px-3 py-1 text-xs text-white/70 mb-6">
                <span>📦</span> For Shippers
              </div>
              <h3 className="text-3xl font-black text-white mb-3">
                Your cargo.
                <br />
                Your terms.
              </h3>
              <p className="text-white/50 text-sm mb-8 max-w-xs">
                Set your route, price, and schedule. Carriers come to you —
                not the other way around.
              </p>
              <div className="grid grid-cols-2 gap-3 mb-8">
                {SHIPPER_FEATURES.map((f) => (
                  <div
                    key={f.title}
                    className="bg-white/6 border border-white/8 rounded-xl p-4"
                  >
                    <span className="text-xl mb-2 block">{f.icon}</span>
                    <p className="text-white text-xs font-semibold mb-1">
                      {f.title}
                    </p>
                    <p className="text-white/45 text-xs leading-relaxed">
                      {f.body}
                    </p>
                  </div>
                ))}
              </div>
              <Link
                href="/register?role=shipper"
                className="inline-flex items-center gap-2 bg-white text-[#0a0a0a] font-bold text-sm px-6 py-3 rounded-xl hover:bg-white/90 transition-colors"
              >
                Start shipping →
              </Link>
            </div>
          </div>

          {/* Carriers card */}
          <div className="relative bg-card border border-border rounded-3xl overflow-hidden p-8 md:p-10">
            <div className="absolute top-0 right-0 w-64 h-64 bg-primary/3 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
            <div className="relative z-10">
              <div className="inline-flex items-center gap-2 bg-muted rounded-full px-3 py-1 text-xs text-muted-foreground mb-6">
                <span>🚛</span> For Carriers
              </div>
              <h3 className="text-3xl font-black text-foreground mb-3">
                More loads.
                <br />
                Less chasing.
              </h3>
              <p className="text-muted-foreground text-sm mb-8 max-w-xs">
                Browse loads near your route, accept with one tap, and get
                paid the moment delivery is confirmed.
              </p>
              <div className="grid grid-cols-2 gap-3 mb-8">
                {CARRIER_FEATURES.map((f) => (
                  <div
                    key={f.title}
                    className="bg-muted/60 border border-border rounded-xl p-4"
                  >
                    <span className="text-xl mb-2 block">{f.icon}</span>
                    <p className="text-foreground text-xs font-semibold mb-1">
                      {f.title}
                    </p>
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      {f.body}
                    </p>
                  </div>
                ))}
              </div>
              <Link
                href="/register?role=carrier"
                className="inline-flex items-center gap-2 bg-foreground text-background font-bold text-sm px-6 py-3 rounded-xl hover:bg-foreground/90 transition-colors"
              >
                Find loads →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

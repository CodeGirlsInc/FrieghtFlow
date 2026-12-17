export default function Trust() {
  return (
    <section className="py-24 px-6 border-y border-border">
      <div className="mx-auto max-w-6xl grid lg:grid-cols-2 gap-16 items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground mb-4">
            Built on trust
          </p>
          <h2 className="text-4xl md:text-5xl font-black text-foreground tracking-tight mb-6">
            Every shipment.
            <br />
            On-chain.
          </h2>
          <p className="text-muted-foreground leading-relaxed mb-6 max-w-md">
            FreightFlow uses the Stellar blockchain to make freight honest.
            Documents are hash-verified and immutable. Payments are held in
            smart-contract escrow and released automatically — no one can
            move the money early.
          </p>
          <div className="flex flex-col gap-4">
            {[
              {
                icon: "🔐",
                label: "Document integrity",
                detail:
                  "SHA-256 hash stored on Stellar. Any tampering is instantly detectable.",
              },
              {
                icon: "🏦",
                label: "Escrow payments",
                detail:
                  "Funds locked until delivery confirmed. No delivery, no payment.",
              },
              {
                icon: "⭐",
                label: "Reputation on-chain",
                detail:
                  "Carrier scores are permanent and publicly verifiable.",
              },
            ].map((item) => (
              <div key={item.label} className="flex gap-4">
                <div className="h-9 w-9 rounded-xl bg-muted flex items-center justify-center text-base shrink-0 mt-0.5">
                  {item.icon}
                </div>
                <div>
                  <p className="font-semibold text-foreground text-sm">
                    {item.label}
                  </p>
                  <p className="text-muted-foreground text-sm mt-0.5">
                    {item.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Visual: chain blocks */}
        <div className="relative flex flex-col gap-3 select-none">
          {[
            {
              label: "Shipment Created",
              hash: "0x4f2a...8e1c",
              status: "Confirmed",
              color:
                "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 dark:text-emerald-400",
            },
            {
              label: "Carrier Accepted",
              hash: "0x9c1b...3f7a",
              status: "Confirmed",
              color:
                "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 dark:text-emerald-400",
            },
            {
              label: "Cargo In Transit",
              hash: "0x2d8e...5a9b",
              status: "Confirmed",
              color:
                "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/20 dark:text-emerald-400",
            },
            {
              label: "Escrow Released",
              hash: "0x7f3c...1d4e",
              status: "Pending…",
              color:
                "text-amber-600 bg-amber-50 dark:bg-amber-900/20 dark:text-amber-400",
            },
          ].map((block, i) => (
            <div
              key={block.label}
              className="relative flex items-center gap-4"
            >
              {i < 3 && (
                <div className="absolute left-4 top-full h-3 w-px bg-border z-10" />
              )}
              <div className="h-8 w-8 rounded-lg bg-muted border border-border flex items-center justify-center shrink-0">
                <span className="text-muted-foreground text-xs font-mono font-bold">
                  {String(i + 1).padStart(2, "0")}
                </span>
              </div>
              <div className="flex-1 flex items-center justify-between bg-card border border-border rounded-xl px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {block.label}
                  </p>
                  <p className="text-xs text-muted-foreground font-mono mt-0.5">
                    {block.hash}
                  </p>
                </div>
                <span
                  className={`text-xs font-medium px-2.5 py-1 rounded-full ${block.color}`}
                >
                  {block.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

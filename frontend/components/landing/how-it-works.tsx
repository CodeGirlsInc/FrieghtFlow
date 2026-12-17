const STEPS = [
  {
    number: "01",
    title: "Post in minutes",
    body: "Describe your cargo, route, weight, and price. No phone calls, no brokers, no guessing.",
  },
  {
    number: "02",
    title: "Carriers compete for your load",
    body: "Pre-vetted carriers browse and accept. Every document is hash-verified on the Stellar blockchain.",
  },
  {
    number: "03",
    title: "Pay only on delivery",
    body: "Funds sit in on-chain escrow until you confirm receipt. No delivery, no payment. Simple.",
  },
];

export default function HowItWorks() {
  return (
    <section className="py-24 px-6">
      <div className="mx-auto max-w-6xl">
        <div className="text-center mb-16">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground mb-3">
            The process
          </p>
          <h2 className="text-4xl md:text-5xl font-black text-foreground tracking-tight">
            Three steps.
            <br className="hidden sm:block" /> No surprises.
          </h2>
          <p className="text-muted-foreground mt-4 max-w-md mx-auto">
            We cut out the brokers, the phone calls, and the uncertainty.
          </p>
        </div>

        <div className="grid md:grid-cols-3 gap-6 relative">
          {/* Connector lines between steps */}
          <div className="hidden md:block absolute top-10 left-1/3 right-1/3 h-px border-t-2 border-dashed border-border z-0" />

          {STEPS.map((step, i) => (
            <div
              key={step.number}
              className="relative bg-card border border-border rounded-2xl p-8 card-hover z-10"
            >
              <div className="flex items-center gap-3 mb-5">
                <span className="text-5xl font-black text-foreground/8 select-none leading-none">
                  {step.number}
                </span>
                <div
                  className={`h-px flex-1 border-t border-dashed border-border ${i === 2 ? "hidden" : "block"}`}
                />
              </div>
              <h3 className="text-xl font-bold text-foreground mb-2">
                {step.title}
              </h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                {step.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const FOOTER_LINKS = {
  Product: [
    "How it works",
    "For Shippers",
    "For Carriers",
    "Pricing",
    "Security",
  ],
  Company: ["About", "Blog", "Careers", "Press", "Contact"],
  Legal: ["Privacy Policy", "Terms of Service", "Cookie Policy"],
};

export default function LandingFooter() {
  return (
    <footer className="bg-[#0a0a0a] border-t border-white/8">
      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-10 pb-12 border-b border-white/8">
          {/* Brand */}
          <div className="col-span-2 md:col-span-1">
            <div className="flex items-center gap-2 mb-4">
              <div className="h-7 w-7 rounded-lg bg-white flex items-center justify-center">
                <span className="text-[#0a0a0a] font-black text-xs">
                  FF
                </span>
              </div>
              <span className="font-bold text-white text-base">
                FreightFlow
              </span>
            </div>
            <p className="text-white/40 text-sm leading-relaxed max-w-xs">
              The freight platform built for the people who move things.
            </p>
          </div>

          {Object.entries(FOOTER_LINKS).map(([category, links]) => (
            <div key={category}>
              <p className="text-white/60 text-xs font-semibold uppercase tracking-widest mb-4">
                {category}
              </p>
              <ul className="space-y-2.5">
                {links.map((link) => (
                  <li key={link}>
                    <span className="text-white/40 text-sm hover:text-white/70 transition-colors cursor-pointer">
                      {link}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-white/30 text-xs">
            © {new Date().getFullYear()} FreightFlow. All rights reserved.
          </p>
          <div className="flex items-center gap-2 text-white/30 text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 pulse-dot inline-block" />
            All systems operational
          </div>
        </div>
      </div>
    </footer>
  );
}

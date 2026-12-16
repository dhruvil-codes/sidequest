const SOURCE_BRANDS = [
  ['GitHub', 'github.png'],
  ['Cloudflare', 'cloudflare.svg'],
  ['Mozilla', 'mozilla.png'],
  ['Devpost', 'devpost.svg'],
  ['DoraHacks', 'dorahacks.svg'],
  ['Vercel', 'vercel.png'],
  ['Protocol Labs', 'protocol.svg'],
];

export function SourceLogosStrip() {
  return (
    <section
      aria-label="Continuously monitored builder programs"
      className="border-b border-hair px-(--gutter-sm) py-10 sm:px-(--gutter) lg:px-12"
    >
      <p className="text-center type-body-sm text-text-3">
        Continuously monitoring live builder programs across
      </p>
      <div className="sq-sources mt-6">
        <div className="sq-source-track">
          {[false, true].map((duplicate) => (
            <ul className="sq-source-group" key={String(duplicate)} aria-hidden={duplicate}>
              {SOURCE_BRANDS.map(([name, file]) => (
                <li key={name} className="sq-source-logo">
                  <img src={`/sources/${file}`} alt="" />
                  {name}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}

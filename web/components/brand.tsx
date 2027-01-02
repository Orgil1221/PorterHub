/** The truck and the wordmark. On text pages it leads back to the map. */
export function Brand({ home = false }: { home?: boolean }) {
  const mark = (
    <>
      <img src="/logo.webp" alt="" width={240} height={152} />
      <span>
        Teever<b>Hub</b>
      </span>
    </>
  );
  return home ? (
    <a className="brand" href="/">
      {mark}
    </a>
  ) : (
    <div className="brand">{mark}</div>
  );
}

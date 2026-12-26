/** The wordmark. On text pages it leads back to the map. */
export function Brand({ home = false }: { home?: boolean }) {
  const mark = (
    <>
      Teever<b>Hub</b>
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

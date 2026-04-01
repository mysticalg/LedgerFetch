export const setDocumentMeta = (
  title: string,
  description: string,
  path = window.location.pathname,
) => {
  document.title = title;

  const ensureMeta = (selector: string, create: () => HTMLMetaElement) => {
    const existing = document.head.querySelector(selector);
    if (existing instanceof HTMLMetaElement) {
      return existing;
    }

    const meta = create();
    document.head.appendChild(meta);
    return meta;
  };

  const descriptionMeta = ensureMeta('meta[name="description"]', () => {
    const meta = document.createElement("meta");
    meta.name = "description";
    return meta;
  });
  descriptionMeta.content = description;

  const ogTitleMeta = ensureMeta('meta[property="og:title"]', () => {
    const meta = document.createElement("meta");
    meta.setAttribute("property", "og:title");
    return meta;
  });
  ogTitleMeta.content = title;

  const ogDescriptionMeta = ensureMeta('meta[property="og:description"]', () => {
    const meta = document.createElement("meta");
    meta.setAttribute("property", "og:description");
    return meta;
  });
  ogDescriptionMeta.content = description;

  const ogTypeMeta = ensureMeta('meta[property="og:type"]', () => {
    const meta = document.createElement("meta");
    meta.setAttribute("property", "og:type");
    return meta;
  });
  ogTypeMeta.content = "website";

  const canonicalHref = new URL(path, window.location.origin).toString();

  const ogUrlMeta = ensureMeta('meta[property="og:url"]', () => {
    const meta = document.createElement("meta");
    meta.setAttribute("property", "og:url");
    return meta;
  });
  ogUrlMeta.content = canonicalHref;

  const canonicalLink =
    document.head.querySelector('link[rel="canonical"]') ??
    document.head.appendChild(
      Object.assign(document.createElement("link"), {
        rel: "canonical",
      }),
    );

  if (canonicalLink instanceof HTMLLinkElement) {
    canonicalLink.href = canonicalHref;
  }
};

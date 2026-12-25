/* Loads photos/videos uploaded from the admin app (Firestore collection "siteMedia").
   Read-only and public: Firestore rules allow anyone to read, only admin users to write.
   The files themselves are hosted on Cloudinary. */
(function () {
  var PROJECT_ID = 'quotation1';

  // Cloudinary delivery helpers (transform is inserted after "/upload/")
  function tx(url, t) { return url.replace('/upload/', '/upload/' + t + '/'); }

  // placement: 'gallery' | 'reel' | 'product'.  category (optional): product page folder, e.g. 'maindoors'.
  window.loadSiteMedia = function (placement, category) {
    var url = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID +
      '/databases/(default)/documents:runQuery';
    function eq(field, value) {
      return { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { stringValue: value } } };
    }
    var body = {
      structuredQuery: {
        from: [{ collectionId: 'siteMedia' }],
        where: category
          ? { compositeFilter: { op: 'AND', filters: [eq('placement', placement), eq('category', category)] } }
          : eq('placement', placement)
      }
    };
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (rows) {
        return rows
          .filter(function (r) { return r.document && r.document.fields; })
          .map(function (r) {
            var f = r.document.fields;
            var raw = f.url && f.url.stringValue;
            if (!raw) return null;
            var kind = f.kind && f.kind.stringValue;
            var item = {
              kind: kind,
              title: (f.title && f.title.stringValue) || '',
              created: (f.createdAt && f.createdAt.timestampValue) || ''
            };
            if (kind === 'video') {
              item.src = tx(raw, 'f_mp4,q_auto,h_720,c_limit');
              item.poster = tx(raw, 'so_1,f_jpg,q_auto,h_720,c_limit').replace(/\.[a-z0-9]+$/i, '.jpg');
            } else {
              item.src = tx(raw, 'f_auto,q_auto,w_1600,c_limit');
              item.thumb = tx(raw, 'f_auto,q_auto,w_700,c_limit');
            }
            return item;
          })
          .filter(Boolean)
          .sort(function (a, b) { return a.created < b.created ? 1 : -1; }); // newest first
      })
      .catch(function () { return []; }); // never break the page if the list can't load
  };
})();

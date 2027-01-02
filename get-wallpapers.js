// Downloads HD nature photos into the backgrounds folder.
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'backgrounds');
fs.mkdirSync(dir, { recursive: true });
(async () => {
  for (const id of [10, 15, 29, 1015, 1016, 1018, 1019, 1036, 1039, 1044]) {
    try {
      const res = await fetch(`https://picsum.photos/id/${id}/3840/2160`);
      if (!res.ok) throw new Error(res.status);
      fs.writeFileSync(path.join(dir, `nature-${id}.jpg`), Buffer.from(await res.arrayBuffer()));
      console.log('Saved photo', id);
    } catch (err) { console.log('Could not get photo', id, err.message); }
  }
})();

// Works out the GitHub user and repository from the GitHub Pages address.
const owner = location.hostname.split('.')[0];
const repo = location.pathname.split('/')[1] || location.hostname;
const releases = `https://github.com/${owner}/${repo}/releases`;
const download = document.getElementById('download');
download.href = `${releases}/latest/download/Nwoke-Setup.exe`;

fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`)
  .then(res => res.ok ? res.json() : Promise.reject())
  .then(release => { document.getElementById('version').textContent = `Latest version: ${release.tag_name}`; })
  .catch(() => {});

document.getElementById('share').onclick = async e => {
  const data = { title: 'Nwoke Browser', text: 'Try the Nwoke browser for Windows', url: location.href };
  try {
    if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(location.href);
      e.target.textContent = 'Link copied';
    }
  } catch {}
};

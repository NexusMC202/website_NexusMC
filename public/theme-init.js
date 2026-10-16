/* Same-origin, parser-time theme selection. No inline script or server storage. */
(function(){var theme='light';try{if(localStorage.getItem('nexus.theme')==='obsidian')theme='obsidian'}catch{}document.documentElement.dataset.theme=theme;})();

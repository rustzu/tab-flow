function isAuthenticated(request) {
  const cookieHeader = request.headers.get('Cookie');
  return cookieHeader && cookieHeader.includes('auth_token=valid_session');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // --- Public Routes ---

    // GET /favicon.ico
    if (url.pathname === '/favicon.ico' && request.method === 'GET') {
      return new Response(FAVICON_SVG, {
        headers: {
          'Content-Type': 'image/svg+xml',
          'Cache-Control': 'public, max-age=315360000', // 缓存10年
        },
      });
    }

    // GET /login
    if (url.pathname === '/login' && request.method === 'GET') {
      return new Response(HTML_LOGIN.replace('{{ERROR_MESSAGE}}', ''), {
        headers: { 'Content-Type': 'text/html;charset=UTF-8' },
      });
    }

    // POST /login
    if (url.pathname === '/login' && request.method === 'POST') {
      const formData = await request.formData();
      const password = formData.get('password');

      // Verify password against KV or default
      const storedPassword = await env.TAB_FLOW_KV.get('auth_password');
      const correctPassword = storedPassword || 'password';

      if (password === correctPassword) {
        return new Response(null, {
          status: 302,
          headers: {
            Location: '/',
            // Removed 'Secure' for local compatibility. In prod, Cloudflare forces HTTPS anyway.
            'Set-Cookie': 'auth_token=valid_session; HttpOnly; Path=/; Max-Age=315360000; SameSite=Lax',
          },
        });
      } else {
        // Invalid password
        const errorHtml = `
                  <div class="mb-6 p-4 rounded-xl bg-red-50 border border-red-100 flex items-center gap-3 text-red-600 animate-bounce-short">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5 flex-shrink-0" viewBox="0 0 20 20" fill="currentColor">
                          <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
                      </svg>
                      <span class="text-sm font-medium">Incorrect password. Please try again.</span>
                  </div>
              `;
        return new Response(HTML_LOGIN.replace('{{ERROR_MESSAGE}}', errorHtml), {
          status: 401,
          headers: { 'Content-Type': 'text/html;charset=UTF-8' },
        });
      }
    }

    // --- Auth Check ---
    if (!isAuthenticated(request)) {
      if (url.pathname.startsWith('/api/')) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(null, { status: 302, headers: { Location: '/login' } });
    }

    // --- Protected Routes ---

    // API Routes

    // GET
    if (url.pathname === '/api/bookmarks' && request.method === 'GET') {
      const data = await env.TAB_FLOW_KV.get('bookmarks', { type: 'json' });
      return new Response(JSON.stringify(data || []), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // POST (Create)
    if (url.pathname === '/api/bookmarks' && request.method === 'POST') {
      const newBookmark = await request.json();
      let bookmarks = await env.TAB_FLOW_KV.get('bookmarks', { type: 'json' });
      if (!bookmarks) bookmarks = [];
      bookmarks.unshift(newBookmark);
      await env.TAB_FLOW_KV.put('bookmarks', JSON.stringify(bookmarks));
      return new Response(JSON.stringify({ status: 'ok' }), { headers: { 'Content-Type': 'application/json' } });
    }

    // PUT (Update - e.g. Favorites)
    if (url.pathname === '/api/bookmarks' && request.method === 'PUT') {
      const updatedItem = await request.json();
      let bookmarks = await env.TAB_FLOW_KV.get('bookmarks', { type: 'json' });
      if (bookmarks) {
        const index = bookmarks.findIndex((b) => b.id === updatedItem.id);
        if (index !== -1) {
          bookmarks[index] = updatedItem;
          await env.TAB_FLOW_KV.put('bookmarks', JSON.stringify(bookmarks));
        }
      }
      return new Response(JSON.stringify({ status: 'ok' }), { headers: { 'Content-Type': 'application/json' } });
    }

    // DELETE
    if (url.pathname === '/api/bookmarks' && request.method === 'DELETE') {
      const id = url.searchParams.get('id');
      let bookmarks = await env.TAB_FLOW_KV.get('bookmarks', { type: 'json' });
      if (bookmarks) {
        bookmarks = bookmarks.filter((b) => b.id !== id);
        await env.TAB_FLOW_KV.put('bookmarks', JSON.stringify(bookmarks));
      }
      return new Response(JSON.stringify({ status: 'ok' }), { headers: { 'Content-Type': 'application/json' } });
    }

    // POST /api/bookmarks/reorder (Batch update order)
    if (url.pathname === '/api/bookmarks/reorder' && request.method === 'POST') {
      const reorderedBookmarks = await request.json();
      await env.TAB_FLOW_KV.put('bookmarks', JSON.stringify(reorderedBookmarks));
      return new Response(JSON.stringify({ status: 'ok' }), { headers: { 'Content-Type': 'application/json' } });
    }

    // Default: Serve App
    return new Response(HTML_INDEX, {
      headers: { 'Content-Type': 'text/html;charset=UTF-8' },
    });
  },
};

// SVG Favicon - TabFlow 图标（标签页风格）
const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs>
  <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
    <stop offset="0%" style="stop-color:#4f46e5;stop-opacity:1" />
    <stop offset="100%" style="stop-color:#6366f1;stop-opacity:1" />
  </linearGradient>
</defs>
<rect width="64" height="64" rx="12" fill="url(#grad)"/>
<g transform="translate(8, 8)" fill="none" stroke="white" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
  <path d="M42 18V40C42 41.1046 41.1046 42 40 42H8C6.89543 42 6 41.1046 6 40V18"/>
  <path d="M6 8C6 6.89543 6.89543 6 8 6H40C41.1046 6 42 6.89543 42 8V18H6V8Z" stroke="white"/>
</g>
<g transform="translate(8, 8)" fill="white">
  <path fill-rule="evenodd" clip-rule="evenodd" d="M12 14C13.1046 14 14 13.1046 14 12C14 10.8954 13.1046 10 12 10C10.8954 10 10 10.8954 10 12C10 13.1046 10.8954 14 12 14Z"/>
  <path fill-rule="evenodd" clip-rule="evenodd" d="M18 14C19.1046 14 20 13.1046 20 12C20 10.8954 19.1046 10 18 10C16.8954 10 16 10.8954 16 12C16 13.1046 16.8954 14 18 14Z"/>
  <path fill-rule="evenodd" clip-rule="evenodd" d="M24 14C25.1046 14 26 13.1046 26 12C26 10.8954 25.1046 10 24 10C22.8954 10 22 10.8954 22 12C22 13.1046 22.8954 14 24 14Z"/>
</g>
</svg>`;

const EMBEDDED_TAILWIND_CSS = `*,:after,:before{--tw-border-spacing-x:0;--tw-border-spacing-y:0;--tw-translate-x:0;--tw-translate-y:0;--tw-rotate:0;--tw-skew-x:0;--tw-skew-y:0;--tw-scale-x:1;--tw-scale-y:1;--tw-pan-x: ;--tw-pan-y: ;--tw-pinch-zoom: ;--tw-scroll-snap-strictness:proximity;--tw-gradient-from-position: ;--tw-gradient-via-position: ;--tw-gradient-to-position: ;--tw-ordinal: ;--tw-slashed-zero: ;--tw-numeric-figure: ;--tw-numeric-spacing: ;--tw-numeric-fraction: ;--tw-ring-inset: ;--tw-ring-offset-width:0px;--tw-ring-offset-color:#fff;--tw-ring-color:rgba(59,130,246,.5);--tw-ring-offset-shadow:0 0 #0000;--tw-ring-shadow:0 0 #0000;--tw-shadow:0 0 #0000;--tw-shadow-colored:0 0 #0000;--tw-blur: ;--tw-brightness: ;--tw-contrast: ;--tw-grayscale: ;--tw-hue-rotate: ;--tw-invert: ;--tw-saturate: ;--tw-sepia: ;--tw-drop-shadow: ;--tw-backdrop-blur: ;--tw-backdrop-brightness: ;--tw-backdrop-contrast: ;--tw-backdrop-grayscale: ;--tw-backdrop-hue-rotate: ;--tw-backdrop-invert: ;--tw-backdrop-opacity: ;--tw-backdrop-saturate: ;--tw-backdrop-sepia: ;--tw-contain-size: ;--tw-contain-layout: ;--tw-contain-paint: ;--tw-contain-style: }::backdrop{--tw-border-spacing-x:0;--tw-border-spacing-y:0;--tw-translate-x:0;--tw-translate-y:0;--tw-rotate:0;--tw-skew-x:0;--tw-skew-y:0;--tw-scale-x:1;--tw-scale-y:1;--tw-pan-x: ;--tw-pan-y: ;--tw-pinch-zoom: ;--tw-scroll-snap-strictness:proximity;--tw-gradient-from-position: ;--tw-gradient-via-position: ;--tw-gradient-to-position: ;--tw-ordinal: ;--tw-slashed-zero: ;--tw-numeric-figure: ;--tw-numeric-spacing: ;--tw-numeric-fraction: ;--tw-ring-inset: ;--tw-ring-offset-width:0px;--tw-ring-offset-color:#fff;--tw-ring-color:rgba(59,130,246,.5);--tw-ring-offset-shadow:0 0 #0000;--tw-ring-shadow:0 0 #0000;--tw-shadow:0 0 #0000;--tw-shadow-colored:0 0 #0000;--tw-blur: ;--tw-brightness: ;--tw-contrast: ;--tw-grayscale: ;--tw-hue-rotate: ;--tw-invert: ;--tw-saturate: ;--tw-sepia: ;--tw-drop-shadow: ;--tw-backdrop-blur: ;--tw-backdrop-brightness: ;--tw-backdrop-contrast: ;--tw-backdrop-grayscale: ;--tw-backdrop-hue-rotate: ;--tw-backdrop-invert: ;--tw-backdrop-opacity: ;--tw-backdrop-saturate: ;--tw-backdrop-sepia: ;--tw-contain-size: ;--tw-contain-layout: ;--tw-contain-paint: ;--tw-contain-style: }/*! tailwindcss v3.4.19 | MIT License | https://tailwindcss.com*/*,:after,:before{box-sizing:border-box;border:0 solid #e5e7eb}:after,:before{--tw-content:""}:host,html{line-height:1.5;-webkit-text-size-adjust:100%;-moz-tab-size:4;-o-tab-size:4;tab-size:4;font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;font-feature-settings:normal;font-variation-settings:normal;-webkit-tap-highlight-color:transparent}body{margin:0;line-height:inherit}hr{height:0;color:inherit;border-top-width:1px}abbr:where([title]){-webkit-text-decoration:underline dotted;text-decoration:underline dotted}h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}a{color:inherit;text-decoration:inherit}b,strong{font-weight:bolder}code,kbd,pre,samp{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,Liberation Mono,Courier New,monospace;font-feature-settings:normal;font-variation-settings:normal;font-size:1em}small{font-size:80%}sub,sup{font-size:75%;line-height:0;position:relative;vertical-align:baseline}sub{bottom:-.25em}sup{top:-.5em}table{text-indent:0;border-color:inherit;border-collapse:collapse}button,input,optgroup,select,textarea{font-family:inherit;font-feature-settings:inherit;font-variation-settings:inherit;font-size:100%;font-weight:inherit;line-height:inherit;letter-spacing:inherit;color:inherit;margin:0;padding:0}button,select{text-transform:none}button,input:where([type=button]),input:where([type=reset]),input:where([type=submit]){-webkit-appearance:button;background-color:transparent;background-image:none}:-moz-focusring{outline:auto}:-moz-ui-invalid{box-shadow:none}progress{vertical-align:baseline}::-webkit-inner-spin-button,::-webkit-outer-spin-button{height:auto}[type=search]{-webkit-appearance:textfield;outline-offset:-2px}::-webkit-search-decoration{-webkit-appearance:none}::-webkit-file-upload-button{-webkit-appearance:button;font:inherit}summary{display:list-item}blockquote,dd,dl,figure,h1,h2,h3,h4,h5,h6,hr,p,pre{margin:0}fieldset{margin:0}fieldset,legend{padding:0}menu,ol,ul{list-style:none;margin:0;padding:0}dialog{padding:0}textarea{resize:vertical}input::-moz-placeholder,textarea::-moz-placeholder{opacity:1;color:#9ca3af}input::placeholder,textarea::placeholder{opacity:1;color:#9ca3af}[role=button],button{cursor:pointer}:disabled{cursor:default}audio,canvas,embed,iframe,img,object,svg,video{display:block;vertical-align:middle}img,video{max-width:100%;height:auto}[hidden]:where(:not([hidden=until-found])){display:none}.login-field-error input{--tw-border-opacity:1;border-color:rgb(251 113 133/var(--tw-border-opacity,1));background-color:rgba(255,241,242,.8);--tw-text-opacity:1;color:rgb(31 41 55/var(--tw-text-opacity,1));--tw-shadow:0 1px 2px 0 rgba(0,0,0,.05);--tw-shadow-colored:0 1px 2px 0 var(--tw-shadow-color);box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow);--tw-shadow-color:rgba(254,205,211,.4);--tw-shadow:var(--tw-shadow-colored)}.login-field-error input:focus{--tw-border-opacity:1;border-color:rgb(244 63 94/var(--tw-border-opacity,1));--tw-bg-opacity:1;background-color:rgb(255 255 255/var(--tw-bg-opacity,1));--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(4px + var(--tw-ring-offset-width)) var(--tw-ring-color);box-shadow:var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow,0 0 #0000);--tw-ring-opacity:1;--tw-ring-color:rgb(255 228 230/var(--tw-ring-opacity,1))}.login-field-error .field-icon{--tw-text-opacity:1;color:rgb(244 63 94/var(--tw-text-opacity,1))}.glass-panel{background:hsla(0,0%,100%,.7);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border:1px solid hsla(0,0%,100%,.5);box-shadow:0 8px 32px 0 rgba(31,38,135,.15)}.login-page{background:linear-gradient(-45deg,#f3f4f6,#e0e7ff,#f3e8ff,#fdf4ff);background-size:400% 400%;animation:gradient 15s ease infinite}.dedupe-checkbox{-webkit-appearance:none;-moz-appearance:none;appearance:none;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact;display:inline-block;vertical-align:middle;background-origin:border-box;-webkit-user-select:none;-moz-user-select:none;user-select:none;height:1rem;width:1rem;color:#2563eb;background-color:#fff;border-color:#6b7280;border-width:1px;--tw-shadow:0 0 #0000;border-radius:0}.dedupe-checkbox:focus{outline:2px solid transparent;outline-offset:2px;--tw-ring-inset:var(--tw-empty,/*!*/ /*!*/);--tw-ring-offset-width:2px;--tw-ring-offset-color:#fff;--tw-ring-color:#2563eb;box-shadow:var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow)}.dedupe-checkbox:checked{border-color:transparent;background-color:currentColor;background-size:100% 100%;background-position:50%;background-repeat:no-repeat;background-image:url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='%23fff' viewBox='0 0 16 16'%3E%3Cpath d='M12.207 4.793a1 1 0 0 1 0 1.414l-5 5a1 1 0 0 1-1.414 0l-2-2a1 1 0 0 1 1.414-1.414L6.5 9.086l4.293-4.293a1 1 0 0 1 1.414 0'/%3E%3C/svg%3E")}@media (forced-colors:active) {.dedupe-checkbox:checked{-webkit-appearance:auto;-moz-appearance:auto;appearance:auto}}.dedupe-checkbox:checked:focus,.dedupe-checkbox:checked:hover{border-color:transparent;background-color:currentColor}.dedupe-checkbox:indeterminate{background-image:url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 16 16'%3E%3Cpath stroke='%23fff' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M4 8h8'/%3E%3C/svg%3E");border-color:transparent;background-color:currentColor;background-size:100% 100%;background-position:50%;background-repeat:no-repeat}@media (forced-colors:active) {.dedupe-checkbox:indeterminate{-webkit-appearance:auto;-moz-appearance:auto;appearance:auto}}.dedupe-checkbox:indeterminate:focus,.dedupe-checkbox:indeterminate:hover{border-color:transparent;background-color:currentColor}.dedupe-checkbox{height:18px;width:18px;flex-shrink:0;cursor:pointer;border-radius:.375rem;border-width:2px;--tw-border-opacity:1;border-color:rgb(203 213 225/var(--tw-border-opacity,1));--tw-bg-opacity:1;background-color:rgb(255 255 255/var(--tw-bg-opacity,1));--tw-text-opacity:1;color:rgb(79 70 229/var(--tw-text-opacity,1));transition-property:all;transition-timing-function:cubic-bezier(.4,0,.2,1);transition-duration:.15s}.dedupe-checkbox:focus{--tw-border-opacity:1;border-color:rgb(129 140 248/var(--tw-border-opacity,1));--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(2px + var(--tw-ring-offset-width)) var(--tw-ring-color);box-shadow:var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow,0 0 #0000);--tw-ring-color:rgba(99,102,241,.25);--tw-ring-offset-width:0px}.dedupe-checkbox:checked{--tw-border-opacity:1;border-color:rgb(79 70 229/var(--tw-border-opacity,1));--tw-bg-opacity:1;background-color:rgb(79 70 229/var(--tw-bg-opacity,1))}.dedupe-checkbox:hover{--tw-border-opacity:1;border-color:rgb(148 163 184/var(--tw-border-opacity,1))}.pointer-events-none{pointer-events:none}.fixed{position:fixed}.absolute{position:absolute}.relative{position:relative}.sticky{position:sticky}.inset-0{inset:0}.inset-y-0{top:0;bottom:0}.-right-1{right:-.25rem}.-right-1\\.5{right:-.375rem}.-top-1{top:-.25rem}.-top-1\\.5{top:-.375rem}.bottom-1{bottom:.25rem}.bottom-1\\/4{bottom:25%}.left-0{left:0}.left-1{left:.25rem}.left-1\\/3{left:33.333333%}.left-1\\/4{left:25%}.left-3{left:.75rem}.right-0{right:0}.right-1{right:.25rem}.right-1\\/4{right:25%}.right-2{right:.5rem}.top-0{top:0}.top-1{top:.25rem}.top-1\\/2{top:50%}.top-1\\/3{top:33.333333%}.top-1\\/4{top:25%}.top-full{top:100%}.-z-10{z-index:-10}.z-50{z-index:50}.z-\\[100\\]{z-index:100}.z-\\[110\\]{z-index:110}.mx-auto{margin-left:auto;margin-right:auto}.mb-1{margin-bottom:.25rem}.mb-1\\.5{margin-bottom:.375rem}.mb-10{margin-bottom:2.5rem}.mb-2{margin-bottom:.5rem}.mb-3{margin-bottom:.75rem}.mb-6{margin-bottom:1.5rem}.ml-0{margin-left:0}.ml-0\\.5{margin-left:.125rem}.ml-1{margin-left:.25rem}.ml-2{margin-left:.5rem}.ml-auto{margin-left:auto}.mr-2{margin-right:.5rem}.mt-1{margin-top:.25rem}.mt-2{margin-top:.5rem}.mt-3{margin-top:.75rem}.mt-4{margin-top:1rem}.block{display:block}.inline-block{display:inline-block}.flex{display:flex}.inline-flex{display:inline-flex}.table{display:table}.grid{display:grid}.hidden{display:none}.h-10{height:2.5rem}.h-12{height:3rem}.h-16{height:4rem}.h-3{height:.75rem}.h-3\\.5{height:.875rem}.h-4{height:1rem}.h-5{height:1.25rem}.h-6{height:1.5rem}.h-7{height:1.75rem}.h-8{height:2rem}.h-9{height:2.25rem}.h-96{height:24rem}.h-\\[18px\\]{height:18px}.h-full{height:100%}.max-h-\\[90vh\\]{max-height:90vh}.min-h-screen{min-height:100vh}.w-10{width:2.5rem}.w-12{width:3rem}.w-3{width:.75rem}.w-3\\.5{width:.875rem}.w-4{width:1rem}.w-48{width:12rem}.w-5{width:1.25rem}.w-56{width:14rem}.w-6{width:1.5rem}.w-7{width:1.75rem}.w-8{width:2rem}.w-9{width:2.25rem}.w-96{width:24rem}.w-full{width:100%}.min-w-0{min-width:0}.min-w-\\[120px\\]{min-width:120px}.min-w-\\[160px\\]{min-width:160px}.min-w-\\[18px\\]{min-width:18px}.max-w-2xl{max-width:42rem}.max-w-\\[1600px\\]{max-width:1600px}.max-w-\\[calc\\(100vw-2rem\\)\\]{max-width:calc(100vw - 2rem)}.max-w-md{max-width:28rem}.max-w-sm{max-width:24rem}.flex-1{flex:1 1 0%}.flex-shrink-0,.shrink-0{flex-shrink:0}.origin-top-left{transform-origin:top left}.origin-top-right{transform-origin:top right}.-translate-y-0{--tw-translate-y:-0px}.-translate-y-0,.-translate-y-1{transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}.-translate-y-1{--tw-translate-y:-0.25rem}.-translate-y-1\\/2{--tw-translate-y:-50%}.-translate-y-1\\/2,.rotate-180{transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}.rotate-180{--tw-rotate:180deg}.scale-100{--tw-scale-x:1;--tw-scale-y:1}.scale-100,.scale-110{transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}.scale-110{--tw-scale-x:1.1;--tw-scale-y:1.1}.scale-95{--tw-scale-x:.95;--tw-scale-y:.95}.scale-95,.transform{transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}@keyframes float{0%,to{transform:translateY(0)}50%{transform:translateY(-10px)}}.animate-float{animation:float 6s ease-in-out infinite}@keyframes spin{to{transform:rotate(1turn)}}.animate-spin{animation:spin 1s linear infinite}.cursor-grab{cursor:grab}.cursor-grabbing{cursor:grabbing}.cursor-pointer{cursor:pointer}.select-none{-webkit-user-select:none;-moz-user-select:none;user-select:none}.grid-cols-1{grid-template-columns:repeat(1,minmax(0,1fr))}.flex-col{flex-direction:column}.flex-wrap{flex-wrap:wrap}.items-start{align-items:flex-start}.items-center{align-items:center}.justify-center{justify-content:center}.justify-between{justify-content:space-between}.gap-1{gap:.25rem}.gap-1\\.5{gap:.375rem}.gap-10{gap:2.5rem}.gap-2{gap:.5rem}.gap-3{gap:.75rem}.gap-4{gap:1rem}.gap-8{gap:2rem}.gap-x-3{-moz-column-gap:.75rem;column-gap:.75rem}.gap-y-1{row-gap:.25rem}.space-y-1>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(.25rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(.25rem*var(--tw-space-y-reverse))}.space-y-2>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(.5rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(.5rem*var(--tw-space-y-reverse))}.space-y-3>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(.75rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(.75rem*var(--tw-space-y-reverse))}.space-y-4>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(1rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(1rem*var(--tw-space-y-reverse))}.space-y-5>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(1.25rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(1.25rem*var(--tw-space-y-reverse))}.space-y-6>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(1.5rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(1.5rem*var(--tw-space-y-reverse))}.divide-y>:not([hidden])~:not([hidden]){--tw-divide-y-reverse:0;border-top-width:calc(1px*(1 - var(--tw-divide-y-reverse)));border-bottom-width:calc(1px*var(--tw-divide-y-reverse))}.divide-slate-100>:not([hidden])~:not([hidden]){--tw-divide-opacity:1;border-color:rgb(241 245 249/var(--tw-divide-opacity,1))}.overflow-hidden{overflow:hidden}.overflow-y-auto{overflow-y:auto}.truncate{overflow:hidden;text-overflow:ellipsis}.truncate,.whitespace-nowrap{white-space:nowrap}.rounded{border-radius:.25rem}.rounded-2xl{border-radius:1rem}.rounded-\\[2rem\\]{border-radius:2rem}.rounded-full{border-radius:9999px}.rounded-lg{border-radius:.5rem}.rounded-md{border-radius:.375rem}.rounded-xl{border-radius:.75rem}.rounded-l-xl{border-top-left-radius:.75rem;border-bottom-left-radius:.75rem}.border{border-width:1px}.border-2{border-width:2px}.border-b{border-bottom-width:1px}.border-r{border-right-width:1px}.border-t{border-top-width:1px}.border-none{border-style:none}.border-brand-400{--tw-border-opacity:1;border-color:rgb(129 140 248/var(--tw-border-opacity,1))}.border-gray-200{--tw-border-opacity:1;border-color:rgb(229 231 235/var(--tw-border-opacity,1))}.border-red-100{--tw-border-opacity:1;border-color:rgb(254 226 226/var(--tw-border-opacity,1))}.border-slate-100{--tw-border-opacity:1;border-color:rgb(241 245 249/var(--tw-border-opacity,1))}.border-slate-200{--tw-border-opacity:1;border-color:rgb(226 232 240/var(--tw-border-opacity,1))}.border-slate-300{--tw-border-opacity:1;border-color:rgb(203 213 225/var(--tw-border-opacity,1))}.border-slate-800{--tw-border-opacity:1;border-color:rgb(30 41 59/var(--tw-border-opacity,1))}.border-transparent{border-color:transparent}.bg-blue-300{--tw-bg-opacity:1;background-color:rgb(147 197 253/var(--tw-bg-opacity,1))}.bg-brand-50{--tw-bg-opacity:1;background-color:rgb(238 242 255/var(--tw-bg-opacity,1))}.bg-brand-50\\/50{background-color:rgba(238,242,255,.5)}.bg-brand-600{--tw-bg-opacity:1;background-color:rgb(79 70 229/var(--tw-bg-opacity,1))}.bg-gray-900{--tw-bg-opacity:1;background-color:rgb(17 24 39/var(--tw-bg-opacity,1))}.bg-indigo-300{--tw-bg-opacity:1;background-color:rgb(165 180 252/var(--tw-bg-opacity,1))}.bg-pink-300{--tw-bg-opacity:1;background-color:rgb(249 168 212/var(--tw-bg-opacity,1))}.bg-purple-300{--tw-bg-opacity:1;background-color:rgb(216 180 254/var(--tw-bg-opacity,1))}.bg-red-50{--tw-bg-opacity:1;background-color:rgb(254 242 242/var(--tw-bg-opacity,1))}.bg-rose-50{--tw-bg-opacity:1;background-color:rgb(255 241 242/var(--tw-bg-opacity,1))}.bg-rose-50\\/50{background-color:rgba(255,241,242,.5)}.bg-rose-500{--tw-bg-opacity:1;background-color:rgb(244 63 94/var(--tw-bg-opacity,1))}.bg-rose-600{--tw-bg-opacity:1;background-color:rgb(225 29 72/var(--tw-bg-opacity,1))}.bg-slate-100{--tw-bg-opacity:1;background-color:rgb(241 245 249/var(--tw-bg-opacity,1))}.bg-slate-50{--tw-bg-opacity:1;background-color:rgb(248 250 252/var(--tw-bg-opacity,1))}.bg-slate-50\\/50{background-color:rgba(248,250,252,.5)}.bg-slate-900{--tw-bg-opacity:1;background-color:rgb(15 23 42/var(--tw-bg-opacity,1))}.bg-slate-900\\/40{background-color:rgba(15,23,42,.4)}.bg-transparent{background-color:transparent}.bg-white{--tw-bg-opacity:1;background-color:rgb(255 255 255/var(--tw-bg-opacity,1))}.bg-white\\/50{background-color:hsla(0,0%,100%,.5)}.bg-white\\/95{background-color:hsla(0,0%,100%,.95)}.bg-gradient-to-tr{background-image:linear-gradient(to top right,var(--tw-gradient-stops))}.from-indigo-500{--tw-gradient-from:#6366f1 var(--tw-gradient-from-position);--tw-gradient-to:rgba(99,102,241,0) var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)}.to-indigo-600{--tw-gradient-to:#4f46e5 var(--tw-gradient-to-position)}.fill-current{fill:currentColor}.object-contain{-o-object-fit:contain;object-fit:contain}.p-1{padding:.25rem}.p-1\\.5{padding:.375rem}.p-2{padding:.5rem}.p-3{padding:.75rem}.p-4{padding:1rem}.p-6{padding:1.5rem}.p-8{padding:2rem}.px-0{padding-left:0;padding-right:0}.px-0\\.5{padding-left:.125rem;padding-right:.125rem}.px-1{padding-left:.25rem;padding-right:.25rem}.px-1\\.5{padding-left:.375rem;padding-right:.375rem}.px-2{padding-left:.5rem;padding-right:.5rem}.px-3{padding-left:.75rem;padding-right:.75rem}.px-4{padding-left:1rem;padding-right:1rem}.px-5{padding-left:1.25rem;padding-right:1.25rem}.px-6{padding-left:1.5rem;padding-right:1.5rem}.py-0{padding-top:0;padding-bottom:0}.py-0\\.5{padding-top:.125rem;padding-bottom:.125rem}.py-1{padding-top:.25rem;padding-bottom:.25rem}.py-10{padding-top:2.5rem;padding-bottom:2.5rem}.py-2{padding-top:.5rem;padding-bottom:.5rem}.py-2\\.5{padding-top:.625rem;padding-bottom:.625rem}.py-3{padding-top:.75rem;padding-bottom:.75rem}.py-3\\.5{padding-top:.875rem;padding-bottom:.875rem}.pl-11{padding-left:2.75rem}.pl-2{padding-left:.5rem}.pl-4{padding-left:1rem}.pl-9{padding-left:2.25rem}.pr-1{padding-right:.25rem}.pr-12{padding-right:3rem}.pr-3{padding-right:.75rem}.pr-4{padding-right:1rem}.pr-8{padding-right:2rem}.pt-0{padding-top:0}.pt-0\\.5{padding-top:.125rem}.pt-4{padding-top:1rem}.text-left{text-align:left}.text-center{text-align:center}.font-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,Liberation Mono,Courier New,monospace}.font-sans{font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif}.text-2xl{font-size:1.5rem;line-height:2rem}.text-3xl{font-size:1.875rem;line-height:2.25rem}.text-4xl{font-size:2.25rem;line-height:2.5rem}.text-\\[10px\\]{font-size:10px}.text-\\[11px\\]{font-size:11px}.text-base{font-size:1rem;line-height:1.5rem}.text-sm{font-size:.875rem;line-height:1.25rem}.text-xl{font-size:1.25rem;line-height:1.75rem}.text-xs{font-size:.75rem;line-height:1rem}.font-bold{font-weight:700}.font-extrabold{font-weight:800}.font-light{font-weight:300}.font-medium{font-weight:500}.font-semibold{font-weight:600}.uppercase{text-transform:uppercase}.capitalize{text-transform:capitalize}.leading-none{line-height:1}.leading-tight{line-height:1.25}.tracking-tight{letter-spacing:-.025em}.tracking-tighter{letter-spacing:-.05em}.tracking-wide{letter-spacing:.025em}.tracking-wider{letter-spacing:.05em}.text-brand-500{--tw-text-opacity:1;color:rgb(99 102 241/var(--tw-text-opacity,1))}.text-brand-600{--tw-text-opacity:1;color:rgb(79 70 229/var(--tw-text-opacity,1))}.text-brand-700{--tw-text-opacity:1;color:rgb(67 56 202/var(--tw-text-opacity,1))}.text-gray-400{--tw-text-opacity:1;color:rgb(156 163 175/var(--tw-text-opacity,1))}.text-gray-500{--tw-text-opacity:1;color:rgb(107 114 128/var(--tw-text-opacity,1))}.text-gray-600{--tw-text-opacity:1;color:rgb(75 85 99/var(--tw-text-opacity,1))}.text-gray-800{--tw-text-opacity:1;color:rgb(31 41 55/var(--tw-text-opacity,1))}.text-red-600{--tw-text-opacity:1;color:rgb(220 38 38/var(--tw-text-opacity,1))}.text-rose-500{--tw-text-opacity:1;color:rgb(244 63 94/var(--tw-text-opacity,1))}.text-rose-600{--tw-text-opacity:1;color:rgb(225 29 72/var(--tw-text-opacity,1))}.text-slate-300{--tw-text-opacity:1;color:rgb(203 213 225/var(--tw-text-opacity,1))}.text-slate-400{--tw-text-opacity:1;color:rgb(148 163 184/var(--tw-text-opacity,1))}.text-slate-500{--tw-text-opacity:1;color:rgb(100 116 139/var(--tw-text-opacity,1))}.text-slate-600{--tw-text-opacity:1;color:rgb(71 85 105/var(--tw-text-opacity,1))}.text-slate-700{--tw-text-opacity:1;color:rgb(51 65 85/var(--tw-text-opacity,1))}.text-slate-800{--tw-text-opacity:1;color:rgb(30 41 59/var(--tw-text-opacity,1))}.text-slate-900{--tw-text-opacity:1;color:rgb(15 23 42/var(--tw-text-opacity,1))}.text-white{--tw-text-opacity:1;color:rgb(255 255 255/var(--tw-text-opacity,1))}.antialiased{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}.placeholder-gray-400::-moz-placeholder{--tw-placeholder-opacity:1;color:rgb(156 163 175/var(--tw-placeholder-opacity,1))}.placeholder-gray-400::placeholder{--tw-placeholder-opacity:1;color:rgb(156 163 175/var(--tw-placeholder-opacity,1))}.placeholder-slate-400::-moz-placeholder{--tw-placeholder-opacity:1;color:rgb(148 163 184/var(--tw-placeholder-opacity,1))}.placeholder-slate-400::placeholder{--tw-placeholder-opacity:1;color:rgb(148 163 184/var(--tw-placeholder-opacity,1))}.opacity-0{opacity:0}.opacity-100{opacity:1}.opacity-25{opacity:.25}.opacity-30{opacity:.3}.opacity-50{opacity:.5}.opacity-75{opacity:.75}.mix-blend-multiply{mix-blend-mode:multiply}.shadow-2xl{--tw-shadow:0 25px 50px -12px rgba(0,0,0,.25);--tw-shadow-colored:0 25px 50px -12px var(--tw-shadow-color)}.shadow-2xl,.shadow-lg{box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow)}.shadow-lg{--tw-shadow:0 10px 15px -3px rgba(0,0,0,.1),0 4px 6px -4px rgba(0,0,0,.1);--tw-shadow-colored:0 10px 15px -3px var(--tw-shadow-color),0 4px 6px -4px var(--tw-shadow-color)}.shadow-sm{--tw-shadow:0 1px 2px 0 rgba(0,0,0,.05);--tw-shadow-colored:0 1px 2px 0 var(--tw-shadow-color)}.shadow-sm,.shadow-xl{box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow)}.shadow-xl{--tw-shadow:0 20px 25px -5px rgba(0,0,0,.1),0 8px 10px -6px rgba(0,0,0,.1);--tw-shadow-colored:0 20px 25px -5px var(--tw-shadow-color),0 8px 10px -6px var(--tw-shadow-color)}.shadow-brand-500{--tw-shadow-color:#6366f1;--tw-shadow:var(--tw-shadow-colored)}.shadow-brand-500\\/20{--tw-shadow-color:rgba(99,102,241,.2);--tw-shadow:var(--tw-shadow-colored)}.shadow-purple-200{--tw-shadow-color:#e9d5ff;--tw-shadow:var(--tw-shadow-colored)}.shadow-rose-500{--tw-shadow-color:#f43f5e;--tw-shadow:var(--tw-shadow-colored)}.shadow-rose-500\\/20{--tw-shadow-color:rgba(244,63,94,.2);--tw-shadow:var(--tw-shadow-colored)}.shadow-slate-200{--tw-shadow-color:#e2e8f0;--tw-shadow:var(--tw-shadow-colored)}.shadow-slate-200\\/50{--tw-shadow-color:rgba(226,232,240,.5);--tw-shadow:var(--tw-shadow-colored)}.outline-none{outline:2px solid transparent;outline-offset:2px}.ring-2{--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(2px + var(--tw-ring-offset-width)) var(--tw-ring-color);box-shadow:var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow,0 0 #0000)}.ring-brand-300{--tw-ring-opacity:1;--tw-ring-color:rgb(165 180 252/var(--tw-ring-opacity,1))}.ring-brand-500{--tw-ring-opacity:1;--tw-ring-color:rgb(99 102 241/var(--tw-ring-opacity,1))}.ring-brand-500\\/20{--tw-ring-color:rgba(99,102,241,.2)}.blur{--tw-blur:blur(8px)}.blur,.blur-3xl{filter:var(--tw-blur) var(--tw-brightness) var(--tw-contrast) var(--tw-grayscale) var(--tw-hue-rotate) var(--tw-invert) var(--tw-saturate) var(--tw-sepia) var(--tw-drop-shadow)}.blur-3xl{--tw-blur:blur(64px)}.filter{filter:var(--tw-blur) var(--tw-brightness) var(--tw-contrast) var(--tw-grayscale) var(--tw-hue-rotate) var(--tw-invert) var(--tw-saturate) var(--tw-sepia) var(--tw-drop-shadow)}.backdrop-blur-sm{--tw-backdrop-blur:blur(4px)}.backdrop-blur-sm,.backdrop-blur-xl{-webkit-backdrop-filter:var(--tw-backdrop-blur) var(--tw-backdrop-brightness) var(--tw-backdrop-contrast) var(--tw-backdrop-grayscale) var(--tw-backdrop-hue-rotate) var(--tw-backdrop-invert) var(--tw-backdrop-opacity) var(--tw-backdrop-saturate) var(--tw-backdrop-sepia);backdrop-filter:var(--tw-backdrop-blur) var(--tw-backdrop-brightness) var(--tw-backdrop-contrast) var(--tw-backdrop-grayscale) var(--tw-backdrop-hue-rotate) var(--tw-backdrop-invert) var(--tw-backdrop-opacity) var(--tw-backdrop-saturate) var(--tw-backdrop-sepia)}.backdrop-blur-xl{--tw-backdrop-blur:blur(24px)}.transition-all{transition-property:all;transition-timing-function:cubic-bezier(.4,0,.2,1);transition-duration:.15s}.transition-colors{transition-property:color,background-color,border-color,text-decoration-color,fill,stroke;transition-timing-function:cubic-bezier(.4,0,.2,1);transition-duration:.15s}.transition-opacity{transition-property:opacity;transition-timing-function:cubic-bezier(.4,0,.2,1);transition-duration:.15s}.transition-transform{transition-property:transform;transition-timing-function:cubic-bezier(.4,0,.2,1);transition-duration:.15s}.duration-100{transition-duration:.1s}.duration-200{transition-duration:.2s}.duration-300{transition-duration:.3s}.duration-500{transition-duration:.5s}.ease-in-out{transition-timing-function:cubic-bezier(.4,0,.2,1)}.animate-bounce-short{animation:bounce-short .3s ease-in-out 2}.animate-shake{animation:shake .45s cubic-bezier(.36,.07,.19,.97)}.animate-in{animation-duration:.1s;animation-fill-mode:both}.fade-in{animation-name:fade-in}.zoom-in-95{animation-name:zoom-in-95}@keyframes shake{0%,to{transform:translateX(0)}20%,60%{transform:translateX(-5px)}40%,80%{transform:translateX(5px)}}@keyframes bounce-short{0%,to{transform:translateY(0)}50%{transform:translateY(-5px)}}@keyframes fade-in{0%{opacity:0}to{opacity:1}}@keyframes zoom-in-95{0%{opacity:0;transform:scale(.95)}to{opacity:1;transform:scale(1)}}::-webkit-scrollbar{width:8px}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:4px}::-webkit-scrollbar-thumb:hover{background:#94a3b8}.focus-within\\:border-brand-500:focus-within{--tw-border-opacity:1;border-color:rgb(99 102 241/var(--tw-border-opacity,1))}.focus-within\\:ring-2:focus-within{--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(2px + var(--tw-ring-offset-width)) var(--tw-ring-color);box-shadow:var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow,0 0 #0000)}.focus-within\\:ring-4:focus-within{--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(4px + var(--tw-ring-offset-width)) var(--tw-ring-color);box-shadow:var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow,0 0 #0000)}.focus-within\\:ring-brand-500\\/10:focus-within{--tw-ring-color:rgba(99,102,241,.1)}.focus-within\\:ring-brand-500\\/20:focus-within{--tw-ring-color:rgba(99,102,241,.2)}.hover\\:-translate-y-0\\.5:hover{--tw-translate-y:-0.125rem}.hover\\:-translate-y-0\\.5:hover,.hover\\:scale-105:hover{transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}.hover\\:scale-105:hover{--tw-scale-x:1.05;--tw-scale-y:1.05}.hover\\:scale-\\[1\\.01\\]:hover{--tw-scale-x:1.01;--tw-scale-y:1.01;transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}.hover\\:border-brand-200:hover{--tw-border-opacity:1;border-color:rgb(199 210 254/var(--tw-border-opacity,1))}.hover\\:border-brand-300:hover{--tw-border-opacity:1;border-color:rgb(165 180 252/var(--tw-border-opacity,1))}.hover\\:border-slate-300:hover{--tw-border-opacity:1;border-color:rgb(203 213 225/var(--tw-border-opacity,1))}.hover\\:bg-black:hover{--tw-bg-opacity:1;background-color:rgb(0 0 0/var(--tw-bg-opacity,1))}.hover\\:bg-brand-50:hover{--tw-bg-opacity:1;background-color:rgb(238 242 255/var(--tw-bg-opacity,1))}.hover\\:bg-brand-700:hover{--tw-bg-opacity:1;background-color:rgb(67 56 202/var(--tw-bg-opacity,1))}.hover\\:bg-rose-50:hover{--tw-bg-opacity:1;background-color:rgb(255 241 242/var(--tw-bg-opacity,1))}.hover\\:bg-rose-700:hover{--tw-bg-opacity:1;background-color:rgb(190 18 60/var(--tw-bg-opacity,1))}.hover\\:bg-slate-100:hover{--tw-bg-opacity:1;background-color:rgb(241 245 249/var(--tw-bg-opacity,1))}.hover\\:bg-slate-50:hover{--tw-bg-opacity:1;background-color:rgb(248 250 252/var(--tw-bg-opacity,1))}.hover\\:text-brand-600:hover{--tw-text-opacity:1;color:rgb(79 70 229/var(--tw-text-opacity,1))}.hover\\:text-brand-700:hover{--tw-text-opacity:1;color:rgb(67 56 202/var(--tw-text-opacity,1))}.hover\\:text-brand-900:hover{--tw-text-opacity:1;color:rgb(49 46 129/var(--tw-text-opacity,1))}.hover\\:text-rose-500:hover{--tw-text-opacity:1;color:rgb(244 63 94/var(--tw-text-opacity,1))}.hover\\:text-rose-600:hover{--tw-text-opacity:1;color:rgb(225 29 72/var(--tw-text-opacity,1))}.hover\\:text-slate-600:hover{--tw-text-opacity:1;color:rgb(71 85 105/var(--tw-text-opacity,1))}.hover\\:text-slate-700:hover{--tw-text-opacity:1;color:rgb(51 65 85/var(--tw-text-opacity,1))}.hover\\:text-slate-900:hover{--tw-text-opacity:1;color:rgb(15 23 42/var(--tw-text-opacity,1))}.hover\\:shadow-lg:hover{--tw-shadow:0 10px 15px -3px rgba(0,0,0,.1),0 4px 6px -4px rgba(0,0,0,.1);--tw-shadow-colored:0 10px 15px -3px var(--tw-shadow-color),0 4px 6px -4px var(--tw-shadow-color)}.hover\\:shadow-lg:hover,.hover\\:shadow-sm:hover{box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow)}.hover\\:shadow-sm:hover{--tw-shadow:0 1px 2px 0 rgba(0,0,0,.05);--tw-shadow-colored:0 1px 2px 0 var(--tw-shadow-color)}.hover\\:shadow-xl:hover{--tw-shadow:0 20px 25px -5px rgba(0,0,0,.1),0 8px 10px -6px rgba(0,0,0,.1);--tw-shadow-colored:0 20px 25px -5px var(--tw-shadow-color),0 8px 10px -6px var(--tw-shadow-color);box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow)}.hover\\:shadow-brand-500\\/30:hover{--tw-shadow-color:rgba(99,102,241,.3);--tw-shadow:var(--tw-shadow-colored)}.hover\\:shadow-slate-200\\/50:hover{--tw-shadow-color:rgba(226,232,240,.5);--tw-shadow:var(--tw-shadow-colored)}.focus\\:border-brand-500:focus{--tw-border-opacity:1;border-color:rgb(99 102 241/var(--tw-border-opacity,1))}.focus\\:border-purple-500:focus{--tw-border-opacity:1;border-color:rgb(168 85 247/var(--tw-border-opacity,1))}.focus\\:bg-white:focus{--tw-bg-opacity:1;background-color:rgb(255 255 255/var(--tw-bg-opacity,1))}.focus\\:outline-none:focus{outline:2px solid transparent;outline-offset:2px}.focus\\:ring-0:focus{--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(var(--tw-ring-offset-width)) var(--tw-ring-color)}.focus\\:ring-0:focus,.focus\\:ring-2:focus{box-shadow:var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow,0 0 #0000)}.focus\\:ring-2:focus{--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(2px + var(--tw-ring-offset-width)) var(--tw-ring-color)}.focus\\:ring-4:focus{--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(4px + var(--tw-ring-offset-width)) var(--tw-ring-color);box-shadow:var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow,0 0 #0000)}.focus\\:ring-brand-100:focus{--tw-ring-opacity:1;--tw-ring-color:rgb(224 231 255/var(--tw-ring-opacity,1))}.focus\\:ring-brand-500\\/20:focus{--tw-ring-color:rgba(99,102,241,.2)}.focus\\:ring-gray-900:focus{--tw-ring-opacity:1;--tw-ring-color:rgb(17 24 39/var(--tw-ring-opacity,1))}.focus\\:ring-purple-100:focus{--tw-ring-opacity:1;--tw-ring-color:rgb(243 232 255/var(--tw-ring-opacity,1))}.focus\\:ring-offset-2:focus{--tw-ring-offset-width:2px}.active\\:translate-y-0:active{--tw-translate-y:0px}.active\\:scale-95:active,.active\\:translate-y-0:active{transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}.active\\:scale-95:active{--tw-scale-x:.95;--tw-scale-y:.95}.active\\:shadow-md:active{--tw-shadow:0 4px 6px -1px rgba(0,0,0,.1),0 2px 4px -2px rgba(0,0,0,.1);--tw-shadow-colored:0 4px 6px -1px var(--tw-shadow-color),0 2px 4px -2px var(--tw-shadow-color);box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow)}.disabled\\:cursor-not-allowed:disabled{cursor:not-allowed}.disabled\\:opacity-50:disabled{opacity:.5}.disabled\\:hover\\:border-slate-200:hover:disabled{--tw-border-opacity:1;border-color:rgb(226 232 240/var(--tw-border-opacity,1))}.disabled\\:hover\\:bg-white:hover:disabled{--tw-bg-opacity:1;background-color:rgb(255 255 255/var(--tw-bg-opacity,1))}.disabled\\:hover\\:text-slate-600:hover:disabled{--tw-text-opacity:1;color:rgb(71 85 105/var(--tw-text-opacity,1))}.group:focus-within .group-focus-within\\:text-purple-500{--tw-text-opacity:1;color:rgb(168 85 247/var(--tw-text-opacity,1))}.group:hover .group-hover\\:translate-x-1{--tw-translate-x:0.25rem;transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}.group:hover .group-hover\\:bg-brand-50{--tw-bg-opacity:1;background-color:rgb(238 242 255/var(--tw-bg-opacity,1))}.group:hover .group-hover\\:text-brand-600{--tw-text-opacity:1;color:rgb(79 70 229/var(--tw-text-opacity,1))}.group:hover .group-hover\\:opacity-100{opacity:1}@media (min-width:640px){.sm\\:grid-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.sm\\:p-10{padding:2.5rem}}@media (min-width:768px){.md\\:text-5xl{font-size:3rem;line-height:1}.md\\:text-base{font-size:1rem;line-height:1.5rem}}@media (min-width:1024px){.lg\\:grid-cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}.lg\\:p-10{padding:2.5rem}.lg\\:px-8{padding-left:2rem;padding-right:2rem}}`;

const HTML_LOGIN = `<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TabFlow - Login</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.ico">
  <style>${EMBEDDED_TAILWIND_CSS}</style>
</head>

<body class="login-page font-sans min-h-screen flex items-center justify-center p-4 overflow-hidden">
  <!-- Decorative background elements -->
  <div class="fixed top-0 left-0 w-full h-full overflow-hidden -z-10">
      <div class="absolute top-1/4 left-1/4 w-96 h-96 bg-purple-300 rounded-full mix-blend-multiply filter blur-3xl opacity-30 animate-float"
          style="animation-delay: 0s"></div>
      <div class="absolute top-1/3 right-1/4 w-96 h-96 bg-blue-300 rounded-full mix-blend-multiply filter blur-3xl opacity-30 animate-float"
          style="animation-delay: 2s"></div>
      <div class="absolute bottom-1/4 left-1/3 w-96 h-96 bg-indigo-300 rounded-full mix-blend-multiply filter blur-3xl opacity-30 animate-float"
          style="animation-delay: 4s"></div>
  </div>

  <div
      class="glass-panel w-full max-w-sm rounded-[2rem] p-8 sm:p-10 transform transition-all hover:scale-[1.01] duration-500">
      <div class="text-center mb-10">
          <div class="inline-block w-12 h-12 mb-6 shadow-lg shadow-brand-500/20 rounded-xl overflow-hidden">
              ${FAVICON_SVG.replace('<svg ', '<svg class="w-full h-full block" ')}
          </div>
          <h1 class="text-2xl font-bold text-gray-800 mb-2">TabFlow</h1>
          <p class="text-gray-500 text-sm">Please enter your password to continue</p>
      </div>

      {{ERROR_MESSAGE}}

      <form id="login-form" action="/login" method="post" class="space-y-6" novalidate>
          <div class="space-y-2">
              <label id="password-label" for="password"
                  class="text-xs font-semibold text-gray-600 uppercase tracking-wider block ml-1 transition-colors duration-200">Password</label>
              <div id="password-field" class="relative group">
                  <input type="password" id="password" name="password" autocomplete="current-password"
                      aria-required="true" aria-invalid="false" aria-describedby="password-error"
                      class="w-full px-5 py-3.5 pr-12 rounded-xl border border-gray-200 focus:ring-4 focus:ring-purple-100 focus:border-purple-500 transition-all duration-300 outline-none bg-white/50 focus:bg-white placeholder-gray-400 text-gray-800"
                      placeholder="••••••••">
                  <div
                      class="field-icon absolute inset-y-0 right-0 pr-4 flex items-center pointer-events-none text-gray-400 group-focus-within:text-purple-500 transition-colors duration-300">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24"
                          stroke="currentColor" aria-hidden="true">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                              d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                      </svg>
                  </div>
              </div>
              <p id="password-error" role="alert" class="hidden mt-2 ml-1 items-center gap-2 text-xs font-medium text-rose-600">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                      <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
                  </svg>
                  <span>Please enter your password to continue</span>
              </p>
          </div>

          <button type="submit"
              class="w-full bg-gray-900 text-white font-medium py-3.5 rounded-xl shadow-lg hover:shadow-xl hover:bg-black focus:outline-none focus:ring-2 focus:ring-gray-900 focus:ring-offset-2 transform transition-all duration-300 active:scale-95 text-sm">
              Unlock <span
                  class="ml-2 inline-block transition-transform duration-300 group-hover:translate-x-1">→</span>
          </button>
      </form>

  </div>
  <script>
    (function () {
      const form = document.getElementById('login-form');
      const input = document.getElementById('password');
      const field = document.getElementById('password-field');
      const label = document.getElementById('password-label');
      const errorEl = document.getElementById('password-error');
      if (!form || !input || !field || !label || !errorEl) return;

      function setFieldError(show) {
        field.classList.toggle('login-field-error', show);
        label.classList.toggle('text-rose-600', show);
        label.classList.toggle('text-gray-600', !show);
        input.setAttribute('aria-invalid', show ? 'true' : 'false');
        errorEl.classList.toggle('hidden', !show);
        errorEl.classList.toggle('flex', show);
        if (show) {
          field.classList.remove('animate-shake');
          void field.offsetWidth;
          field.classList.add('animate-shake');
          field.addEventListener('animationend', function onEnd() {
            field.classList.remove('animate-shake');
            field.removeEventListener('animationend', onEnd);
          });
        }
      }

      form.addEventListener('submit', function (e) {
        if (!input.value.trim()) {
          e.preventDefault();
          setFieldError(true);
          input.focus();
        }
      });

      input.addEventListener('input', function () {
        if (input.value.trim()) setFieldError(false);
      });

      input.addEventListener('blur', function () {
        if (!input.value.trim() && errorEl.classList.contains('flex')) {
          setFieldError(true);
        }
      });
    })();
  </script>
</body>

</html>`;

const HTML_INDEX = `<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>TabFlow - Tab Manager</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.ico">
  <style>${EMBEDDED_TAILWIND_CSS}</style>
</head>

<body class="bg-slate-50 text-slate-900 font-sans antialiased min-h-screen flex flex-col">
  <!-- App Root -->
  <div id="app" class="flex flex-col flex-1 h-full"></div>

  <!-- Preact Application -->
  <script type="module">
      import { h, render } from 'https://esm.sh/preact@10.19.3';
      import { useState, useEffect, useRef } from 'https://esm.sh/preact@10.19.3/hooks';
      import htm from 'https://esm.sh/htm@3.1.1';

      const html = htm.bind(h);

      const searchEngines = {
          google: {
              url: 'https://www.google.com/search',
              placeholder: 'Search Google...',
              icon: html\`<svg class="h-5 w-5" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path><path fill="none" d="M0 0h48v48H0z"></path></svg>\`
          },
          bing: {
              url: 'https://www.bing.com/search',
              placeholder: 'Search Bing...',
              icon: html\`<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M11.97 7.569a.92.92 0 00-.805.863c-.013.195-.01.209.43 1.347 1 2.59 1.242 3.214 1.283 3.302.099.213.237.413.41.592.134.138.222.212.37.311.26.176.39.224 1.405.527.989.295 1.529.49 1.994.723.603.302 1.024.644 1.29 1.051.191.292.36.815.434 1.342.029.206.029.661 0 .847a2.491 2.491 0 01-.376 1.026c-.1.151-.065.126.081-.058.415-.52.838-1.408 1.054-2.213a6.728 6.728 0 00.102-3.012 6.626 6.626 0 00-3.291-4.53 104.157 104.157 0 00-1.322-.698l-.254-.133a737.941 737.941 0 01-1.575-.827c-.548-.29-.78-.406-.846-.426a1.376 1.376 0 00-.29-.045l-.093.01z" fill="url(#lobe-icons-bing-fill-0)"></path><path d="M13.164 17.24a4.385 4.385 0 00-.202.125 511.45 511.45 0 00-1.795 1.115 163.087 163.087 0 01-.989.614l-.463.288a99.198 99.198 0 01-1.502.941c-.326.2-.704.334-1.09.387-.18.024-.52.024-.7 0a2.807 2.807 0 01-1.318-.538 3.665 3.665 0 01-.543-.545 2.837 2.837 0 01-.506-1.141 2.161 2.161 0 00-.041-.182c-.008-.008.006.138.032.33.027.199.085.487.147.733.482 1.907 1.85 3.457 3.705 4.195a6.31 6.31 0 001.658.412c.22.025.844.035 1.074.017 1.054-.08 1.972-.393 2.913-.992a325.28 325.28 0 01.937-.596l.384-.244.684-.435.234-.149.009-.005.025-.017.013-.007.172-.11.597-.38c.76-.481.987-.65 1.34-.998.148-.146.37-.394.381-.425.002-.007.042-.068.088-.136a2.49 2.49 0 00.373-1.023 4.181 4.181 0 000-.847 4.336 4.336 0 00-.318-1.137c-.224-.472-.7-.9-1.383-1.245a2.972 2.972 0 00-.406-.181c-.01 0-.646.392-1.413.87a7089.171 7089.171 0 00-1.658 1.031l-.439.274z" fill="url(#lobe-icons-bing-fill-1)" fill-rule="nonzero"></path><path d="M4.003 14.946l.004 3.33.042.193c.134.604.366 1.04.77 1.445a2.701 2.701 0 001.955.814c.536 0 1-.135 1.479-.43l.703-.435.556-.346V8.003c0-2.306-.004-3.675-.012-3.782a2.734 2.734 0 00-.797-1.765c-.145-.144-.268-.24-.637-.496A1780.102 1780.102 0 015.762.362C5.406.115 5.38.098 5.271.059a.943.943 0 00-1.254.696C4.003.818 4 1.659 4 6.223v5.394H4l.003 3.329z" fill="url(#lobe-icons-bing-fill-2)" fill-rule="nonzero"></path><defs><radialGradient cx="93.717%" cy="77.818%" fx="93.717%" fy="77.818%" gradientTransform="scale(-1 -.7146) rotate(49.288 2.035 -2.198)" id="lobe-icons-bing-fill-0" r="143.691%"><stop offset="0%" stop-color="#00CACC"></stop><stop offset="100%" stop-color="#048FCE"></stop></radialGradient><radialGradient cx="13.893%" cy="71.448%" fx="13.893%" fy="71.448%" gradientTransform="scale(.6042 1) rotate(-23.34 .184 .494)" id="lobe-icons-bing-fill-1" r="149.21%"><stop offset="0%" stop-color="#00BBEC"></stop><stop offset="100%" stop-color="#2756A9"></stop></radialGradient><linearGradient id="lobe-icons-bing-fill-2" x1="50%" x2="50%" y1="0%" y2="100%"><stop offset="0%" stop-color="#00BBEC"></stop><stop offset="100%" stop-color="#2756A9"></stop></linearGradient></defs></svg>\`
          },
          baidu: {
              url: 'https://www.baidu.com/s',
              placeholder: '搜索百度...',
              paramName: 'wd',
              icon: html\`<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8.859 11.735c1.017-1.71 4.059-3.083 6.202.286 1.579 2.284 4.284 4.397 4.284 4.397s2.027 1.601.73 4.684c-1.24 2.956-5.64 1.607-6.005 1.49l-.024-.009s-1.746-.568-3.776-.112c-2.026.458-3.773.286-3.773.286l-.045-.001c-.328-.01-2.38-.187-3.001-2.968-.675-3.028 2.365-4.687 2.592-4.968.226-.288 1.802-1.37 2.816-3.085zm.986 1.738v2.032h-1.64s-1.64.138-2.213 2.014c-.2 1.252.177 1.99.242 2.148.067.157.596 1.073 1.927 1.342h3.078v-7.514l-1.394-.022zm3.588 2.191l-1.44.024v3.956s.064.985 1.44 1.344h3.541v-5.3h-1.528v3.979h-1.46s-.466-.068-.553-.447v-3.556zM9.82 16.715v3.06H8.58s-.863-.045-1.126-1.049c-.136-.445.02-.959.088-1.16.063-.203.353-.671.951-.85H9.82zm9.525-9.036c2.086 0 2.646 2.06 2.646 2.742 0 .688.284 3.597-2.309 3.655-2.595.057-2.704-1.77-2.704-3.08 0-1.374.277-3.317 2.367-3.317zM4.24 6.08c1.523-.135 2.645 1.55 2.762 2.513.07.625.393 3.486-1.975 4-2.364.515-3.244-2.249-2.984-3.544 0 0 .28-2.797 2.197-2.969zm8.847-1.483c.14-1.31 1.69-3.316 2.931-3.028 1.236.285 2.367 1.944 2.137 3.37-.224 1.428-1.345 3.313-3.095 3.082-1.748-.226-2.143-1.823-1.973-3.424zM9.425 1c1.307 0 2.364 1.519 2.364 3.398 0 1.879-1.057 3.4-2.364 3.4s-2.367-1.521-2.367-3.4C7.058 2.518 8.118 1 9.425 1z" fill="#2932E1" fill-rule="nonzero"></path></svg>\`
          }
      };

      // --- Components ---

      function Header() {
          return html\`
              <header class="h-16 px-6 lg:px-8 flex items-center justify-between bg-white border-b border-slate-200 sticky top-0 z-50">
                  <div class="flex items-center gap-3">
                      <div class="h-8 w-8 bg-brand-600 rounded-lg flex items-center justify-center text-white font-bold text-xl shadow-sm shadow-brand-500/20"> 
                          <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24"
                              stroke="currentColor">
                              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                                  d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                          </svg>
                      </div>
                      <span class="text-xl font-bold text-slate-800 tracking-tight">TabFlow</span>
                  </div>
                  <button class="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                  </button>
              </header>
          \`;
      }

      function Clock() {
          const [now, setNow] = useState(new Date());

          useEffect(() => {
              const timer = setInterval(() => setNow(new Date()), 1000);
              return () => clearInterval(timer);
          }, []);

          const dateOptions = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
          const dateString = now.toLocaleDateString('en-US', dateOptions);
          const timeString = now.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });

          return html\`
              <motion.div class="flex flex-col items-center justify-center text-center mt-2 px-2">
                  <span class="text-3xl md:text-5xl font-extrabold text-slate-800 tracking-tight">\${timeString}</span>
                  <span class="mt-1 text-sm md:text-base font-medium text-slate-500">\${dateString}</span>
              </div>
          \`;
      }

      function SearchBar() {
          const [engine, setEngine] = useState('google');
          const [dropdownOpen, setDropdownOpen] = useState(false);
          const wrapperRef = useRef(null);

          const currentEngine = searchEngines[engine];

          // Close dropdown on click outside
          useEffect(() => {
              function handleClickOutside(event) {
                  if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
                      setDropdownOpen(false);
                  }
              }
              document.addEventListener('mousedown', handleClickOutside);
              return () => document.removeEventListener('mousedown', handleClickOutside);
          }, []);

          return html\`
              <form action=\${currentEngine.url} method="get" target="_blank"
                  class="max-w-2xl mx-auto w-full relative group flex items-center bg-white rounded-xl border-2 border-slate-200 hover:border-slate-300 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/10 transition-all shadow-sm">
                  
                  <div class="relative h-full" ref=\${wrapperRef}>
                      <button type="button" onClick=\${() => setDropdownOpen(!dropdownOpen)} 
                          class="h-full pl-4 pr-3 flex items-center justify-center border-r border-slate-200 hover:bg-slate-50 rounded-l-xl transition-colors outline-none focus:outline-none">
                          \${currentEngine.icon}
                      </button>

                      \${dropdownOpen && html\`
                          <div class="absolute top-full left-0 mt-2 w-48 bg-white rounded-xl shadow-xl border border-slate-100 overflow-hidden z-50 transform origin-top-left">
                              \${Object.entries(searchEngines).map(([key, config]) => html\`
                                  <button type="button" key=\${key} onClick=\${() => { setEngine(key); setDropdownOpen(false); }}
                                      class="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 text-left text-sm font-medium text-slate-700 transition-colors">
                                      \${config.icon}
                                      <span class="capitalize">\${key}</span>
                                  </button>
                              \`)}
                          </div>
                      \`}
                  </div>

                  <input type="text" name=\${currentEngine.paramName || 'q'} 
                      class="block w-full pl-4 pr-4 py-2.5 bg-transparent border-none text-base text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-0"
                      placeholder=\${currentEngine.placeholder} />
                  
                  <button type="submit" class="pr-4 pl-2 flex items-center cursor-pointer text-slate-400 hover:text-brand-600 transition-colors">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                          <path fill-rule="evenodd" d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z" clip-rule="evenodd" />
                      </svg>
                  </button>
              </form>
          \`;
      }

      const ICON_COLOR_PRESETS = [
          '#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316',
          '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#64748b',
      ];

      const DEFAULT_CUSTOM_ICON = { bgColor: '#6366f1', text: '' };

      function normalizeUrl(raw) {
          const trimmed = (raw || '').trim();
          if (!trimmed) return null;
          const withProtocol = /^https?:\\/\\//i.test(trimmed) ? trimmed : \`https://\${trimmed}\`;
          try {
              return new URL(withProtocol).href;
          } catch (e) {
              return null;
          }
      }

      function normalizeUrlForDedup(raw) {
          const normalized = normalizeUrl(raw);
          if (!normalized) return null;
          try {
              const u = new URL(normalized);
              let hostname = u.hostname.toLowerCase();
              if (hostname.startsWith('www.')) hostname = hostname.slice(4);
              // 同域名视为重复：忽略 http/https、路径、查询参数、锚点
              return hostname;
          } catch (e) {
              return null;
          }
      }

      function findDuplicateUrlGroups(tabs) {
          const map = new Map();
          tabs.forEach(tab => {
              const key = normalizeUrlForDedup(tab.url);
              if (!key) return;
              if (!map.has(key)) map.set(key, []);
              map.get(key).push(tab);
          });
          return Array.from(map.entries())
              .filter(([, groupTabs]) => groupTabs.length > 1)
              .map(([key, groupTabs]) => ({ key, tabs: groupTabs }));
      }

      function getFavicon(url) {
          try {
              const urlObj = new URL(url);
              if (urlObj.protocol === 'file:' || urlObj.hostname === 'localhost' || urlObj.hostname === '127.0.0.1' || !urlObj.hostname.includes('.')) {
                  return null;
              }
              return \`https://www.google.com/s2/favicons?domain=\${urlObj.hostname}&sz=64\`;
          } catch (e) {
              return null;
          }
      }

      function getCustomIconDisplay(tab) {
          const text = (tab.customIcon?.text || tab.title || '?').trim().toUpperCase();
          return text || '?';
      }

      function TabIcon({ tab, className = 'w-9 h-9' }) {
          const [imgError, setImgError] = useState(false);
          const useCustom = tab.iconType === 'custom' && tab.customIcon;

          useEffect(() => {
              setImgError(false);
          }, [tab.url, tab.iconType]);

          if (useCustom) {
              const bg = tab.customIcon.bgColor || DEFAULT_CUSTOM_ICON.bgColor;
              const displayText = getCustomIconDisplay(tab);
              return html\`
                  <div
                      class="\${className} rounded-lg shadow-sm border border-slate-100 flex-shrink-0 flex items-center justify-center text-white font-bold select-none overflow-hidden min-w-0"
                      style=\${{ backgroundColor: bg }}
                      title=\${displayText}>
                      <span class="block w-full min-w-0 truncate text-center text-[10px] leading-tight px-0.5">\${displayText}</span>
                  </div>
              \`;
          }

          const favicon = getFavicon(tab.url);
          if (imgError || !favicon) {
              return html\`
                  <div class="\${className} rounded-lg shadow-sm border border-slate-100 flex-shrink-0 bg-slate-50 flex items-center justify-center text-slate-400">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                          <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM4.332 8.027a6.012 6.012 0 011.912-2.706C6.512 5.73 6.974 6 7.5 6A1.5 1.5 0 019 7.5V8a2 2 0 004 0 2 2 0 011.523-1.943A5.977 5.977 0 0116 10c0 .34-.028.675-.083 1H15a2 2 0 00-2 2v2.197A5.973 5.973 0 0110 16v-2a2 2 0 00-2-2 2 2 0 01-2-2 2 2 0 00-1.668-1.973z" clip-rule="evenodd" />
                      </svg>
                  </div>
              \`;
          }

          return html\`
              <img src=\${favicon} onError=\${() => setImgError(true)} alt="" class="\${className} p-1 rounded-lg shadow-sm border border-slate-100 flex-shrink-0 object-contain bg-white" />
          \`;
      }

      function TabCard({ tab, onToggleFavorite, onDelete, onEdit, onDragStart, onDragEnd, onDragOver, onDrop, isDragging, dragOver }) {
          // Parse URL for display
          let displayUrl = tab.url;
          try {
              displayUrl = new URL(tab.url).hostname;
          } catch (e) { /* ignore */ }

          // Handle card click to open URL in new window
          const handleCardClick = (e) => {
              // Only open if click is not on a button or interactive element
              if (e.target.tagName !== 'BUTTON' && !e.target.closest('button')) {
                  window.open(tab.url, '_blank');
              }
          };

          return html\`
              <div 
                  draggable="true"
                  onDragStart=\${(e) => { onDragStart && onDragStart(e, tab.id); e.stopPropagation(); }}
                  onDragEnd=\${() => { onDragEnd && onDragEnd(); }}
                  onDragOver=\${(e) => { onDragOver && onDragOver(e, tab.id); }}
                  onDrop=\${(e) => { onDrop && onDrop(e, tab.id); }}
                  onClick=\${handleCardClick} 
                  class="group bg-white rounded-xl border border-slate-200 p-3 hover:shadow-lg hover:shadow-slate-200/50 hover:border-brand-200 hover:-translate-y-0.5 transition-all duration-300 cursor-pointer relative overflow-hidden flex flex-col gap-2 \${isDragging ? 'opacity-50 scale-95 cursor-grabbing' : 'cursor-grab'} \${dragOver ? 'border-brand-400 bg-brand-50/50 ring-2 ring-brand-300' : ''}">
                  
                  <!-- Top Row: Icon, Title, URL -->
                  <div class="flex items-center gap-3">
                      <\${TabIcon} tab=\${tab} />
                      
                      <div class="flex flex-col min-w-0 flex-1">
                          <h3 class="font-semibold text-sm text-slate-800 truncate leading-tight" title=\${tab.title}>\${tab.title}</h3>
                          <span class="text-[11px] text-slate-400 truncate font-mono pt-0.5">\${displayUrl}</span>
                      </div>
                  </div>

                  <!-- Bottom Row: Tags & Actions -->
                  <div class="flex items-center justify-between mt-1 pl-11">
                      <!-- Tags -->
                      <div class="flex-1 min-w-0 flex items-center gap-1 overflow-hidden mr-2">
                          \${tab.tags.map(tag => html\`
                              <span class="flex-shrink-0 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-bold uppercase tracking-wider group-hover:bg-brand-50 group-hover:text-brand-600 transition-colors">
                                  \${tag}
                              </span>
                          \`)}
                      </div>

                      <!-- Actions -->
                      <div class="flex items-center gap-1">
                          <div class="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                              <button onClick=\${(e) => { e.stopPropagation(); onEdit(tab); }} class="p-1.5 text-slate-400 hover:text-brand-600 hover:bg-brand-50 rounded-md transition-colors" title="Edit">
                                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                                      <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                  </svg>
                              </button>
                              <button onClick=\${(e) => { e.stopPropagation(); onDelete(tab.id); }} class="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors" title="Delete">
                                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                                      <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                  </svg>
                              </button>
                          </div>
                          <button onClick=\${(e) => { e.stopPropagation(); onToggleFavorite(tab.id); }}
                              title=\${tab.favorite ? 'Remove from favorites' : 'Add to favorites'}
                              class="p-1.5 rounded-md transition-all duration-200 \${tab.favorite ? 'opacity-100 text-rose-500 bg-rose-50' : 'opacity-0 group-hover:opacity-100 text-slate-300 hover:text-rose-500 hover:bg-rose-50'}">
                              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 \${tab.favorite ? 'fill-current' : ''}" viewBox="0 0 20 20" fill="currentColor" stroke="currentColor" stroke-width=\${tab.favorite ? '0' : '1.5'}>
                                  <path fill-rule="evenodd" d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z" clip-rule="evenodd" />
                              </svg>
                          </button>
                      </div>
                  </div>
              </div>
          \`;
      }


      function TabModal({ isOpen, onClose, onSave, initialData, allTags }) {
          const [formData, setFormData] = useState({ title: '', url: '' });
          const [tags, setTags] = useState([]);
          const [tagInput, setTagInput] = useState('');
          const [iconType, setIconType] = useState('site');
          const [customIcon, setCustomIcon] = useState({ ...DEFAULT_CUSTOM_ICON });
          const [isFetchingSiteIcon, setIsFetchingSiteIcon] = useState(false);
          const [errors, setErrors] = useState({ title: false, url: false, iconText: false });
          const titleFieldRef = useRef(null);
          const urlFieldRef = useRef(null);
          const iconTextFieldRef = useRef(null);

          const errorIcon = html\`
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
              </svg>
          \`;

          // Reset or pre-fill form when modal opens
          useEffect(() => {
              if (!isOpen) return;
              if (initialData) {
                  setFormData({ title: initialData.title, url: initialData.url });
                  setTags(initialData.tags || []);
                  setIconType(initialData.iconType === 'custom' ? 'custom' : 'site');
                  setCustomIcon(initialData.customIcon ? { ...initialData.customIcon } : { ...DEFAULT_CUSTOM_ICON });
              } else {
                  setFormData({ title: '', url: '' });
                  setTags([]);
                  setIconType('site');
                  setCustomIcon({ ...DEFAULT_CUSTOM_ICON });
              }
              setTagInput('');
              setIsFetchingSiteIcon(false);
              setErrors({ title: false, url: false, iconText: false });
          }, [isOpen, initialData]);

          if (!isOpen) return null;

          const shakeField = (fieldRef) => {
              const el = fieldRef.current;
              if (!el) return;
              el.classList.remove('animate-shake');
              void el.offsetWidth;
              el.classList.add('animate-shake');
              const onEnd = () => {
                  el.classList.remove('animate-shake');
                  el.removeEventListener('animationend', onEnd);
              };
              el.addEventListener('animationend', onEnd);
          };

          const setFieldError = (field, show) => {
              setErrors(prev => ({ ...prev, [field]: show }));
              if (show) {
                  if (field === 'title') shakeField(titleFieldRef);
                  if (field === 'url') shakeField(urlFieldRef);
                  if (field === 'iconText') shakeField(iconTextFieldRef);
              }
          };

          const handleInputChange = (e) => {
              const { name, value } = e.target;
              setFormData(prev => ({ ...prev, [name]: value }));
              if (value.trim() && errors[name]) {
                  setFieldError(name, false);
              }
          };

          const handleIconTypeChange = (type) => {
              setIconType(type);
              if (type === 'custom' && !customIcon.text.trim() && formData.title.trim()) {
                  setCustomIcon(prev => ({ ...prev, text: formData.title.trim() }));
              }
              if (type === 'site' && errors.iconText) {
                  setFieldError('iconText', false);
              }
          };

          const handleCustomIconTextChange = (e) => {
              const value = e.target.value;
              setCustomIcon(prev => ({ ...prev, text: value }));
              if (value.trim() && errors.iconText) {
                  setFieldError('iconText', false);
              }
          };

          const handleFetchWebsiteIcon = async () => {
              const normalized = normalizeUrl(formData.url);
              if (!normalized) {
                  setFieldError('url', true);
                  shakeField(urlFieldRef);
                  return;
              }
              setFieldError('url', false);
              if (normalized !== formData.url) {
                  setFormData(prev => ({ ...prev, url: normalized }));
              }
              setIconType('site');
              if (errors.iconText) {
                  setFieldError('iconText', false);
              }
              const favicon = getFavicon(normalized);
              if (!favicon) return;
              setIsFetchingSiteIcon(true);
              try {
                  await new Promise((resolve) => {
                      const img = new Image();
                      img.onload = () => resolve(true);
                      img.onerror = () => resolve(false);
                      img.src = favicon;
                  });
              } finally {
                  setIsFetchingSiteIcon(false);
              }
          };

          const previewTab = {
              title: formData.title,
              url: formData.url,
              iconType,
              customIcon,
          };

          const handleBlur = (e) => {
              const { name, value } = e.target;
              if (!value.trim() && errors[name]) {
                  setFieldError(name, true);
              }
          };

          const handleSubmit = (e) => {
              e.preventDefault();
              const titleEmpty = !formData.title.trim();
              const urlEmpty = !formData.url.trim();
              const iconTextEmpty = iconType === 'custom' && !customIcon.text.trim();
              if (titleEmpty) setFieldError('title', true);
              if (urlEmpty) setFieldError('url', true);
              if (iconTextEmpty) {
                  setFieldError('iconText', true);
                  shakeField(iconTextFieldRef);
              }
              if (titleEmpty || urlEmpty || iconTextEmpty) return;

              const payload = {
                  ...formData,
                  tags,
                  iconType,
              };
              if (iconType === 'custom') {
                  payload.customIcon = {
                      bgColor: customIcon.bgColor || DEFAULT_CUSTOM_ICON.bgColor,
                      text: customIcon.text.trim().toUpperCase(),
                  };
              }
              onSave(payload);
          };

          // Tag Handlers
          const addTag = (tag) => {
              const trimmed = tag.trim();
              if (trimmed && !tags.includes(trimmed)) {
                  setTags([...tags, trimmed]);
              }
              setTagInput('');
          };

          const removeTag = (tagToRemove) => {
              setTags(tags.filter(t => t !== tagToRemove));
          };

          const handleTagKeyDown = (e) => {
              if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addTag(tagInput);
              } else if (e.key === 'Backspace' && !tagInput && tags.length > 0) {
                  removeTag(tags[tags.length - 1]);
              }
          };

          return html\`
              <div class="fixed inset-0 z-[100]">
                  <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" onClick=\${onClose}></div>
                  <div class="absolute inset-0 flex items-center justify-center p-4">
                      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-md transform transition-all scale-100 p-6 flex flex-col max-h-[90vh]">
                          <div class="flex justify-between items-center mb-6">
                              <h3 class="text-xl font-bold text-slate-800">\${initialData ? 'Edit Tab' : 'Add New Tab'}</h3>
                              <button onClick=\${onClose} class="text-slate-400 hover:text-slate-600 transition-colors">
                                  <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                                  </svg>
                              </button>
                          </div>

                          <form onSubmit=\${handleSubmit} class="space-y-5 overflow-y-auto px-1" novalidate>
                              <div class="space-y-2">
                                  <label for="tab-title" class="text-xs font-semibold uppercase tracking-wider block ml-1 transition-colors duration-200 \${errors.title ? 'text-rose-600' : 'text-slate-600'}">
                                      Title<span class="text-rose-500 ml-0.5" aria-hidden="true">*</span>
                                  </label>
                                  <div ref=\${titleFieldRef} id="tab-title-field" class="\${errors.title ? 'login-field-error' : ''}">
                                      <input type="text" id="tab-title" name="title" autocomplete="off"
                                          aria-required="true" aria-invalid=\${errors.title ? 'true' : 'false'} aria-describedby="tab-title-error"
                                          placeholder="e.g. GitHub Dashboard" value=\${formData.title}
                                          onChange=\${handleInputChange} onBlur=\${handleBlur}
                                          class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-4 focus:ring-brand-100 focus:border-brand-500 transition-all duration-300 outline-none bg-white placeholder-slate-400 text-slate-800" />
                                  </div>
                                  <p id="tab-title-error" role="alert" class="\${errors.title ? 'flex' : 'hidden'} mt-2 ml-1 items-center gap-2 text-xs font-medium text-rose-600">
                                      \${errorIcon}
                                      <span>Please enter a title</span>
                                  </p>
                              </div>
                              <div class="space-y-2">
                                  <label for="tab-url" class="text-xs font-semibold uppercase tracking-wider block ml-1 transition-colors duration-200 \${errors.url ? 'text-rose-600' : 'text-slate-600'}">
                                      URL<span class="text-rose-500 ml-0.5" aria-hidden="true">*</span>
                                  </label>
                                  <div ref=\${urlFieldRef} id="tab-url-field" class="\${errors.url ? 'login-field-error' : ''} flex gap-2">
                                      <input type="text" id="tab-url" name="url" autocomplete="off"
                                          aria-required="true" aria-invalid=\${errors.url ? 'true' : 'false'} aria-describedby="tab-url-error"
                                          placeholder="https://..." value=\${formData.url}
                                          onChange=\${handleInputChange} onBlur=\${handleBlur}
                                          class="flex-1 min-w-0 px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-4 focus:ring-brand-100 focus:border-brand-500 transition-all duration-300 outline-none bg-white placeholder-slate-400 text-slate-800" />
                                      <button type="button" onClick=\${handleFetchWebsiteIcon} disabled=\${isFetchingSiteIcon}
                                          title="Get website icon" aria-label="Get website icon"
                                          class="flex-shrink-0 px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:border-brand-300 hover:text-brand-600 focus:ring-4 focus:ring-brand-100 focus:border-brand-500 transition-all duration-300 outline-none disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white disabled:hover:border-slate-200 disabled:hover:text-slate-600">
                                          \${isFetchingSiteIcon ? html\`
                                              <svg class="h-5 w-5 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                                                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                                                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                              </svg>
                                          \` : html\`
                                              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                                                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                              </svg>
                                          \`}
                                      </button>
                                  </div>
                                  <p id="tab-url-error" role="alert" class="\${errors.url ? 'flex' : 'hidden'} mt-2 ml-1 items-center gap-2 text-xs font-medium text-rose-600">
                                      \${errorIcon}
                                      <span>Please enter a URL</span>
                                  </p>
                              </div>
                              <!-- Interactive Tag Selector -->
                              <div>
                                  <label class="text-xs font-semibold text-slate-600 uppercase tracking-wider block ml-1 mb-2">Tags</label>
                                  
                                  <div class="space-y-3">
                                      <!-- Selected Tags & Input -->
                                      <div class="flex flex-wrap gap-2 p-2 rounded-xl border border-slate-200 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20 transition-all bg-white">
                                          \${tags.map(tag => html\`
                                              <span class="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-brand-50 text-brand-700 text-xs font-semibold">
                                                  \${tag}
                                                  <button type="button" onClick=\${() => removeTag(tag)} class="hover:text-brand-900 transition-colors">
                                                      <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                                                          <path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd" />
                                                      </svg>
                                                  </button>
                                              </span>
                                          \`)}
                                          <input type="text" 
                                              class="flex-1 min-w-[120px] outline-none text-sm py-1 bg-transparent"
                                              placeholder=\${tags.length === 0 ? "Type tag & hit Enter..." : ""}
                                              value=\${tagInput}
                                              onInput=\${(e) => setTagInput(e.target.value)}
                                              onKeyDown=\${handleTagKeyDown}
                                          />
                                      </div>

                                      <!-- Suggested Tags -->
                                      \${allTags && allTags.length > 0 && html\`
                                          <div>
                                              <p class="text-xs text-slate-400 font-medium mb-1.5 uppercase tracking-wide">Suggested</p>
                                              <div class="flex flex-wrap gap-1.5">
                                                  \${allTags.filter(t => !tags.includes(t)).map(tag => html\`
                                                      <button type="button" onClick=\${() => addTag(tag)} 
                                                          class="px-2 py-1 rounded-lg border border-slate-200 text-slate-600 text-xs font-medium hover:bg-slate-50 hover:border-slate-300 transition-all">
                                                          + \${tag}
                                                      </button>
                                                  \`)}
                                              </div>
                                          </div>
                                      \`}
                                  </div>
                              </div>

                              <div class="space-y-3">
                                  <div class="flex items-center justify-between ml-1">
                                      <label class="text-xs font-semibold text-slate-600 uppercase tracking-wider">Icon</label>
                                      <\${TabIcon} tab=\${previewTab} className="w-10 h-10" />
                                  </div>
                                  <div class="flex p-1 bg-slate-100 rounded-xl">
                                      <button type="button" onClick=\${() => handleIconTypeChange('site')}
                                          class="flex-1 px-3 py-2 rounded-lg text-xs font-semibold transition-all \${iconType === 'site' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}">
                                          Website Icon
                                      </button>
                                      <button type="button" onClick=\${() => handleIconTypeChange('custom')}
                                          class="flex-1 px-3 py-2 rounded-lg text-xs font-semibold transition-all \${iconType === 'custom' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}">
                                          Custom Icon
                                      </button>
                                  </div>
                                  \${iconType === 'custom' && html\`
                                      <div class="space-y-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50">
                                          <div>
                                              <span class="text-xs font-medium text-slate-500 block mb-2 ml-0.5">Background</span>
                                              <div class="flex flex-wrap gap-2 items-center">
                                                  \${ICON_COLOR_PRESETS.map(color => html\`
                                                      <button type="button" title=\${color}
                                                          onClick=\${() => setCustomIcon(prev => ({ ...prev, bgColor: color }))}
                                                          class="w-7 h-7 rounded-lg border-2 transition-all \${customIcon.bgColor === color ? 'border-slate-800 scale-110' : 'border-transparent hover:scale-105'}"
                                                          style=\${{ backgroundColor: color }} />
                                                  \`)}
                                                  <label class="relative w-7 h-7 rounded-lg border border-slate-200 overflow-hidden cursor-pointer hover:border-slate-300" title="Pick color">
                                                      <input type="color" class="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                                                          value=\${customIcon.bgColor}
                                                          onInput=\${(e) => setCustomIcon(prev => ({ ...prev, bgColor: e.target.value }))} />
                                                      <span class="absolute inset-0 flex items-center justify-center text-[10px] text-slate-400 pointer-events-none">+</span>
                                                  </label>
                                              </div>
                                          </div>
                                          <div class="space-y-2">
                                              <label for="tab-icon-text" class="text-xs font-semibold uppercase tracking-wider block ml-0.5 transition-colors duration-200 \${errors.iconText ? 'text-rose-600' : 'text-slate-600'}">
                                                  Icon Text<span class="text-rose-500 ml-0.5" aria-hidden="true">*</span>
                                              </label>
                                              <div ref=\${iconTextFieldRef} class="\${errors.iconText ? 'login-field-error' : ''}">
                                                  <input type="text" id="tab-icon-text" autocomplete="off"
                                                      placeholder="e.g. GitHub" value=\${customIcon.text}
                                                      onInput=\${handleCustomIconTextChange}
                                                      class="w-full px-4 py-2.5 rounded-xl border border-slate-200 focus:ring-4 focus:ring-brand-100 focus:border-brand-500 transition-all duration-300 outline-none bg-white placeholder-slate-400 text-slate-800 uppercase" />
                                              </div>
                                              <p id="tab-icon-text-error" role="alert" class="\${errors.iconText ? 'flex' : 'hidden'} mt-2 ml-1 items-center gap-2 text-xs font-medium text-rose-600">
                                                  \${errorIcon}
                                                  <span>Please enter icon text</span>
                                              </p>
                                          </div>
                                      </div>
                                  \`}
                              </div>
                              
                              <div class="flex gap-3 pt-4 border-t border-slate-100">
                                  <button type="button" onClick=\${onClose} class="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-medium hover:bg-slate-50 transition-colors">Cancel</button>
                                  <button type="submit" class="flex-1 px-4 py-2.5 rounded-xl bg-brand-600 text-white font-medium hover:bg-brand-700 shadow-lg shadow-brand-500/20 hover:shadow-brand-500/30 transition-all">
                                      \${initialData ? 'Save Changes' : 'Add Tab'}
                                  </button>
                              </div>
                          </form>
                      </div>
                  </div>
              </div>
          \`;
      }

      function ConfirmModal({ isOpen, onClose, onConfirm, title, message }) {
          if (!isOpen) return null;

          return html\`
              <div class="fixed inset-0 z-[110]">
                  <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" onClick=\${onClose}></div>
                  <div class="absolute inset-0 flex items-center justify-center p-4">
                      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm transform transition-all scale-100 p-6">
                          <h3 class="text-xl font-bold text-slate-800 mb-2">\${title}</h3>
                          <p class="text-slate-600 mb-6">\${message}</p>
                          <div class="flex gap-3">
                              <button onClick=\${onClose} class="flex-1 px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-medium hover:bg-slate-50 transition-colors">Cancel</button>
                              <button onClick=\${onConfirm} class="flex-1 px-4 py-2 rounded-xl bg-rose-600 text-white font-medium hover:bg-rose-700 shadow-lg shadow-rose-500/20 transition-all">Delete</button>
                          </div>
                      </div>
                  </div>
              </div>
          \`;
      }

      function DuplicateTabsModal({ isOpen, onClose, duplicateGroups, onDeleteSelected }) {
          const [selectedIds, setSelectedIds] = useState(new Set());
          const [isDeleting, setIsDeleting] = useState(false);

          useEffect(() => {
              if (!isOpen) return;
              const ids = new Set();
              duplicateGroups.forEach(group => {
                  group.tabs.slice(1).forEach(tab => ids.add(tab.id));
              });
              setSelectedIds(ids);
              setIsDeleting(false);
          }, [isOpen, duplicateGroups]);

          if (!isOpen) return null;

          const toggleTab = (id) => {
              const next = new Set(selectedIds);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              setSelectedIds(next);
          };

          const toggleGroup = (group, selectAll) => {
              const next = new Set(selectedIds);
              group.tabs.forEach(tab => {
                  if (selectAll) next.add(tab.id);
                  else next.delete(tab.id);
              });
              setSelectedIds(next);
          };

          const selectAllDuplicates = () => {
              const ids = new Set();
              duplicateGroups.forEach(group => {
                  group.tabs.slice(1).forEach(tab => ids.add(tab.id));
              });
              setSelectedIds(ids);
          };

          const handleDelete = async () => {
              if (selectedIds.size === 0) return;
              setIsDeleting(true);
              await onDeleteSelected(Array.from(selectedIds));
              setIsDeleting(false);
          };

          const totalDuplicates = duplicateGroups.reduce((sum, g) => sum + g.tabs.length, 0);

          return html\`
              <div class="fixed inset-0 z-[110]">
                  <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" onClick=\${onClose}></div>
                  <div class="absolute inset-0 flex items-center justify-center p-4">
                      <div class="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col transform transition-all scale-100">
                          <div class="p-6 border-b border-slate-100 shrink-0">
                              <div class="flex items-start justify-between gap-4">
                                  <div>
                                      <h3 class="text-xl font-bold text-slate-800 mb-1">URL 去重</h3>
                                      <p class="text-sm text-slate-500">
                                          \${duplicateGroups.length === 0
                                              ? '未发现重复的标签页'
                                              : html\`发现 \${duplicateGroups.length} 组同域名重复，共 \${totalDuplicates} 个标签页。规则：忽略 http/https、www 及路径差异。勾选要删除的项，每组建议至少保留一个。\`}
                                      </p>
                                  </div>
                                  <button onClick=\${onClose} class="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors shrink-0">
                                      <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                                          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                                      </svg>
                                  </button>
                              </div>
                              \${duplicateGroups.length > 0 && html\`
                                  <div class="mt-4 flex items-center gap-2">
                                      <button onClick=\${selectAllDuplicates} class="text-xs font-medium text-brand-600 hover:text-brand-700 hover:bg-brand-50 px-2 py-1 rounded-md transition-colors">
                                          选中重复项（每组保留第一个）
                                      </button>
                                      <span class="text-slate-300">|</span>
                                      <button onClick=\${() => setSelectedIds(new Set())} class="text-xs font-medium text-slate-500 hover:text-slate-700 hover:bg-slate-100 px-2 py-1 rounded-md transition-colors">
                                          清除选择
                                      </button>
                                  </div>
                              \`}
                          </div>

                          <div class="overflow-y-auto flex-1 p-6 space-y-4">
                              \${duplicateGroups.length === 0 ? html\`
                                  <div class="text-center py-10 text-slate-400">
                                      <svg xmlns="http://www.w3.org/2000/svg" class="h-12 w-12 mx-auto mb-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                      </svg>
                                      <p class="text-sm font-medium">所有标签页均不重复</p>
                                  </div>
                              \` : duplicateGroups.map(group => {
              const allSelected = group.tabs.every(t => selectedIds.has(t.id));
              return html\`
                                  <div key=\${group.key} class="border border-slate-200 rounded-xl overflow-hidden">
                                      <div class="px-4 py-2.5 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
                                          <span class="text-xs font-mono text-slate-500 truncate flex-1" title=\${group.key}>\${group.key}</span>
                                          <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">同域名</span>
                                          <span class="text-[10px] font-bold uppercase tracking-wider text-brand-600 bg-brand-50 px-2 py-0.5 rounded-md shrink-0">\${group.tabs.length} 个</span>
                                      </div>
                                      <div class="divide-y divide-slate-100">
                                          \${group.tabs.map((tab, idx) => html\`
                                              <label key=\${tab.id} class="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-slate-50 transition-colors \${selectedIds.has(tab.id) ? 'bg-rose-50/50' : ''}">
                                                  <input type="checkbox"
                                                      checked=\${selectedIds.has(tab.id)}
                                                      onChange=\${() => toggleTab(tab.id)}
                                                      class="dedupe-checkbox" />
                                                  <\${TabIcon} tab=\${tab} className="w-8 h-8" />
                                                  <div class="flex-1 min-w-0">
                                                      <div class="flex items-center gap-2">
                                                          <span class="text-sm font-medium text-slate-800 truncate">\${tab.title}</span>
                                                          \${idx === 0 && html\`<span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">首个</span>\`}
                                                          \${tab.favorite && html\`<svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 text-rose-500 fill-current shrink-0" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M3.172 5.172a4 4 0 015.656 0L10 6.343l1.172-1.171a4 4 0 115.656 5.656L10 17.657l-6.828-6.829a4 4 0 010-5.656z" clip-rule="evenodd" /></svg>\`}
                                                      </div>
                                                      <span class="text-[11px] text-slate-400 truncate font-mono block">\${tab.url}</span>
                                                  </div>
                                              </label>
                                          \`)}
                                      </div>
                                      <div class="px-4 py-2 bg-slate-50/50 border-t border-slate-100 flex gap-2">
                                          <button onClick=\${() => toggleGroup(group, true)} class="text-[11px] font-medium text-slate-500 hover:text-slate-700 transition-colors">全选</button>
                                          <span class="text-slate-300">·</span>
                                          <button onClick=\${() => toggleGroup(group, false)} class="text-[11px] font-medium text-slate-500 hover:text-slate-700 transition-colors">全不选</button>
                                          \${allSelected && html\`<span class="text-[11px] text-rose-500 ml-auto">⚠ 将删除整组</span>\`}
                                      </div>
                                  </div>
                              \`;})}
                          </div>

                          <div class="p-6 border-t border-slate-100 flex gap-3 shrink-0">
                              <button onClick=\${onClose} class="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-medium hover:bg-slate-50 transition-colors">取消</button>
                              \${duplicateGroups.length > 0 && html\`
                                  <button
                                      onClick=\${handleDelete}
                                      disabled=\${selectedIds.size === 0 || isDeleting}
                                      class="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 text-white font-medium hover:bg-rose-700 shadow-lg shadow-rose-500/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed">
                                      \${isDeleting ? '删除中...' : html\`删除选中 (\${selectedIds.size})\`}
                                  </button>
                              \`}
                          </div>
                      </div>
                  </div>
              </div>
          \`;
      }

      function TabManager() {
          const [tabs, setTabs] = useState([]);
          const [isLoading, setIsLoading] = useState(true);
          const [viewMode, setViewMode] = useState('all'); // 'all', 'favorites'
          const [selectedTags, setSelectedTags] = useState(new Set()); // Multi-select tags
          const [searchKeyword, setSearchKeyword] = useState('');
          const [isTagDropdownOpen, setIsTagDropdownOpen] = useState(false);

          // Modal States
          const [isModalOpen, setIsModalOpen] = useState(false);
          const [editingTab, setEditingTab] = useState(null);
          const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
          const [selectedTabId, setSelectedTabId] = useState(null);
          const [isDedupeModalOpen, setIsDedupeModalOpen] = useState(false);

          // Drag & Drop States
          const [draggedTabId, setDraggedTabId] = useState(null);
          const [dragOverTabId, setDragOverTabId] = useState(null);

          // Compute unique tags from current tabs only (for Filters)
          const existingTagsSet = new Set();
          tabs.forEach(tab => {
              if (tab.tags) tab.tags.forEach(t => existingTagsSet.add(t));
          });
          const existingTags = Array.from(existingTagsSet).sort();

          // Compute all tags including defaults (for Modal Suggestions)
          const defaultTags = [];
          const allTags = Array.from(new Set([...defaultTags, ...existingTags])).sort();

          const tagRef = useRef(null);

          // Fetch Tabs on Mount
          useEffect(() => {
              fetchTabs();
          }, []);

          const fetchTabs = async () => {
              try {
                  const res = await fetch('/api/bookmarks');
                  if (res.ok) {
                      const data = await res.json();
                      setTabs(data);
                  }
              } catch (error) {
                  console.error('Failed to fetch tabs', error);
              } finally {
                  setIsLoading(false);
              }
          };

          // Close tag dropdown on click outside
          useEffect(() => {
              function handleClickOutside(event) {
                  if (tagRef.current && !tagRef.current.contains(event.target)) {
                      setIsTagDropdownOpen(false);
                  }
              }
              document.addEventListener('mousedown', handleClickOutside);
              return () => document.removeEventListener('mousedown', handleClickOutside);
          }, []);


          const toggleTag = (tag) => {
              const newTags = new Set(selectedTags);
              if (newTags.has(tag)) {
                  newTags.delete(tag);
              } else {
                  newTags.add(tag);
              }
              setSelectedTags(newTags);
          };

          const toggleFavorite = async (id) => {
              const tab = tabs.find(t => t.id === id);
              if (!tab) return;
              
              const updatedTab = { ...tab, favorite: !tab.favorite };
              
              // Optimistic update
              setTabs(tabs.map(t => t.id === id ? updatedTab : t));

              try {
                   await fetch('/api/bookmarks', {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(updatedTab)
                  });
              } catch (e) {
                  console.error('Failed to update favorite', e);
                  // Revert on error (optional implementation)
                  fetchTabs();
              }
          };

          const handleOpenModal = (tab = null) => {
              setEditingTab(tab);
              setIsModalOpen(true);
          };

          const handleCloseModal = () => {
              setIsModalOpen(false);
              setEditingTab(null);
          };

          const handleSaveTab = async (tabData) => {
              handleCloseModal(); // Close immediately for better UX
              
              try {
                  if (editingTab) {
                      // Update existing
                      const updatedTab = { ...editingTab, ...tabData };
                       // Optimistic
                      setTabs(tabs.map(t => t.id === editingTab.id ? updatedTab : t));

                      await fetch('/api/bookmarks', {
                          method: 'PUT',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(updatedTab)
                      });
                  } else {
                      // Create new
                      const newTab = {
                          id: Date.now().toString(), // Ensure ID is string for consistency if needed, but number is fine too. Using string to be safe.
                          ...tabData,
                          favorite: false,
                          timestamp: Date.now()
                      };
                       // Optimistic
                      setTabs([newTab, ...tabs]);

                      await fetch('/api/bookmarks', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify(newTab)
                      });
                  }
                   // Sync with server to be sure
                   fetchTabs(); 
              } catch (e) {
                   console.error('Failed to save tab', e);
                   fetchTabs(); // Revert
              }
          };

          const handleDeleteTab = (id) => {
              setIsConfirmModalOpen(true);
              setSelectedTabId(id);
          };

          const handleConfirmDelete = async () => {
              if (selectedTabId) {
                  const idToDelete = selectedTabId;
                  setIsConfirmModalOpen(false);
                  setSelectedTabId(null);
                  
                  // Optimistic
                  setTabs(tabs.filter(t => t.id !== idToDelete));

                  try {
                      await fetch(\`/api/bookmarks?id=\${idToDelete}\`, { method: 'DELETE' });
                  } catch (e) {
                      console.error('Failed to delete tab', e);
                      fetchTabs();
                  }
              }
          };

          const handleEditTab = (tab) => {
              handleOpenModal(tab);
          };

          const duplicateGroups = findDuplicateUrlGroups(tabs);
          const duplicateTabCount = duplicateGroups.reduce((sum, g) => sum + g.tabs.length - 1, 0);

          const handleBatchDelete = async (ids) => {
              if (!ids.length) return;
              const idSet = new Set(ids);
              setTabs(tabs.filter(t => !idSet.has(t.id)));
              setIsDedupeModalOpen(false);
              try {
                  await Promise.all(ids.map(id => fetch(\`/api/bookmarks?id=\${id}\`, { method: 'DELETE' })));
              } catch (e) {
                  console.error('Failed to batch delete tabs', e);
                  fetchTabs();
              }
          };

          // Drag & Drop Handlers
          const handleDragStart = (e, tabId) => {
              setDraggedTabId(tabId);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/html', tabId);
          };

          const handleDragEnd = () => {
              setDraggedTabId(null);
              setDragOverTabId(null);
          };

          const handleDragOver = (e, tabId) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (tabId !== draggedTabId) {
                  setDragOverTabId(tabId);
              }
          };

          const handleDrop = async (e, targetTabId) => {
              e.preventDefault();
              e.stopPropagation();

              if (!draggedTabId || draggedTabId === targetTabId) {
                  setDragOverTabId(null);
                  return;
              }

              // Get the current tabs order (before filtering)
              const currentTabs = [...tabs];
              const draggedIndex = currentTabs.findIndex(t => t.id === draggedTabId);
              const targetIndex = currentTabs.findIndex(t => t.id === targetTabId);

              if (draggedIndex === -1 || targetIndex === -1) {
                  setDragOverTabId(null);
                  return;
              }

              // Reorder tabs
              const reorderedTabs = [...currentTabs];
              const [draggedTab] = reorderedTabs.splice(draggedIndex, 1);
              reorderedTabs.splice(targetIndex, 0, draggedTab);

              // Optimistic update
              setTabs(reorderedTabs);
              setDragOverTabId(null);

              // Save to backend
              try {
                  await fetch('/api/bookmarks/reorder', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(reorderedTabs)
                  });
              } catch (error) {
                  console.error('Failed to reorder tabs', error);
                  // Revert on error
                  fetchTabs();
              }
          };

          // Filtering Logic
          let displayedTabs = tabs;

          // 1. Filter by View Mode
          if (viewMode === 'favorites') {
              displayedTabs = displayedTabs.filter(t => t.favorite);
          }

          // 2. Filter by Tags (Check if tab has ANY of the selected tags)
          if (selectedTags.size > 0) {
              displayedTabs = displayedTabs.filter(t => t.tags.some(tag => selectedTags.has(tag)));
          }

          // 3. Filter by keyword (title, URL, tags)
          const keyword = searchKeyword.trim().toLowerCase();
          if (keyword) {
              displayedTabs = displayedTabs.filter(t =>
                  (t.title && t.title.toLowerCase().includes(keyword)) ||
                  (t.url && t.url.toLowerCase().includes(keyword)) ||
                  (t.tags && t.tags.some(tag => tag.toLowerCase().includes(keyword)))
              );
          }

          return html\`
              <div class="flex flex-col gap-10">
                   <div class="max-w-2xl mx-auto w-full">
                      <\${SearchBar} />
                  </div>

                  <!-- Filter Row -->
                  <div class="flex items-center justify-between gap-4">
                      
                      <div class="flex items-center gap-4 flex-wrap">
                          <div class="bg-slate-100 p-1 rounded-xl flex items-center shrink-0">
                              <button onClick=\${() => setViewMode('all')} 
                                  class="px-5 py-2 rounded-lg text-sm font-medium transition-all \${viewMode === 'all' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}">
                                  All
                              </button>
                              <button onClick=\${() => setViewMode('favorites')} 
                                  class="px-5 py-2 rounded-lg text-sm font-medium transition-all \${viewMode === 'favorites' ? 'bg-white text-rose-500 shadow-sm' : 'text-slate-500 hover:text-rose-500'}">
                                  Favorites
                              </button>
                          </div>
                          <div class="relative" ref=\${tagRef}>
                              <button onClick=\${() => setIsTagDropdownOpen(!isTagDropdownOpen)} 
                                  class="px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:border-brand-300 hover:text-brand-600 hover:shadow-sm transition-all flex items-center gap-2 outline-none focus:ring-2 focus:ring-brand-500/20 \${isTagDropdownOpen ? 'border-brand-400 ring-2 ring-brand-500/20 text-brand-600' : ''}">
                                  <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 \${selectedTags.size > 0 ? 'text-brand-500' : 'text-slate-400'}" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                                  </svg>
                                  <span>
                                      \${selectedTags.size === 0 ? 'Filters' : html\`<span class="text-brand-600">\${selectedTags.size} Active</span>\`}
                                  </span>
                                  <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-slate-400 transition-transform duration-200 \${isTagDropdownOpen ? 'rotate-180' : ''}" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                                  </svg>
                              </button>

                              \${isTagDropdownOpen && html\`
                                  <div class="absolute top-full right-0 mt-3 w-56 max-w-[calc(100vw-2rem)] bg-white/95 backdrop-blur-xl rounded-2xl shadow-2xl shadow-slate-200/50 border border-slate-100 overflow-hidden z-50 p-2 transform origin-top-right animate-in fade-in zoom-in-95 duration-100">
                                      <div class="px-3 py-2 flex items-center justify-between mb-1">
                                          <span class="text-xs font-semibold text-slate-400 uppercase tracking-wider">Filter by Tag</span>
                                          \${selectedTags.size > 0 && html\`
                                              <button onClick=\${() => setSelectedTags(new Set())} class="text-[10px] font-medium text-brand-600 hover:text-brand-700 hover:bg-brand-50 px-2 py-0.5 rounded-md transition-colors">
                                                  Clear
                                              </button>
                                          \`}
                                      </div>
                                      <div class="space-y-1">
                                          \${existingTags.map(tag => {
              const isSelected = selectedTags.has(tag);
              return html\`
                                              <label key=\${tag} class="flex items-center justify-between px-3 py-2.5 rounded-xl cursor-pointer transition-all \${isSelected ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900'} group">
                                                  <div class="flex items-center">
                                                      <input type="checkbox" 
                                                          checked=\${isSelected} 
                                                          onChange=\${() => toggleTag(tag)}
                                                          class="hidden" />
                                                      <span class="text-sm font-medium">\${tag}</span>
                                                  </div>
                                                  \${isSelected && html\`
                                                      <svg class="w-4 h-4 text-brand-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
                                                          <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                                                      </svg>
                                                  \`}
                                              </label>
                                          \`})}
                                      </div>
                                  </div>
                              \`}
                          </div>
                          <div class="relative min-w-[160px] w-48">
                              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                                  <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                              </svg>
                              <input
                                  type="text"
                                  value=\${searchKeyword}
                                  onInput=\${(e) => setSearchKeyword(e.target.value)}
                                  placeholder="搜索标题、URL、标签..."
                                  class="w-full pl-9 pr-8 py-2.5 bg-white border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 hover:border-slate-300 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 outline-none transition-all" />
                              \${searchKeyword && html\`
                                  <button type="button" onClick=\${() => setSearchKeyword('')}
                                      class="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
                                      title="清除搜索">
                                      <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                                          <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                                      </svg>
                                  </button>
                              \`}
                          </div>
                      </div>
                      <div class="flex items-center gap-2 shrink-0">
                          <button onClick=\${() => setIsDedupeModalOpen(true)}
                              class="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-600 hover:border-brand-300 hover:text-brand-600 hover:shadow-sm transition-all flex items-center gap-2 whitespace-nowrap relative"
                              title="查找并删除 URL 重复的标签页">
                              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                                  <path stroke-linecap="round" stroke-linejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                              </svg>
                              URL 去重
                              \${duplicateTabCount > 0 && html\`
                                  <span class="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none">\${duplicateTabCount}</span>
                              \`}
                          </button>
                          <button onClick=\${() => handleOpenModal()} class="px-6 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold shadow-lg shadow-brand-500/20 hover:bg-brand-700 hover:shadow-brand-500/30 hover:-translate-y-0.5 active:translate-y-0 active:shadow-md transition-all flex items-center gap-2 whitespace-nowrap shrink-0">
                              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                                  <path fill-rule="evenodd" d="M10 3a1 1 0 011 1v5h5a1 1 0 110 2h-5v5a1 1 0 11-2 0v-5H4a1 1 0 110-2h5V4a1 1 0 011-1z" clip-rule="evenodd" />
                              </svg>
                          </button>
                      </div>
                  </div>

                  <div class="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                      \${displayedTabs.map(tab => html\`
                          <\${TabCard} 
                              key=\${tab.id} 
                              tab=\${tab} 
                              onToggleFavorite=\${toggleFavorite} 
                              onDelete=\${handleDeleteTab} 
                              onEdit=\${handleEditTab}
                              onDragStart=\${handleDragStart}
                              onDragEnd=\${handleDragEnd}
                              onDragOver=\${handleDragOver}
                              onDrop=\${handleDrop}
                              isDragging=\${draggedTabId === tab.id}
                              dragOver=\${dragOverTabId === tab.id}
                          />
                      \`)}
                  </div>

                  <\${ConfirmModal} 
                      isOpen=\${isConfirmModalOpen} 
                      onClose=\${() => setIsConfirmModalOpen(false)} 
                      onConfirm=\${handleConfirmDelete} 
                      title="Delete Tab" 
                      message="Are you sure you want to delete this tab? This action cannot be undone." 
                  />

                  <\${TabModal} isOpen=\${isModalOpen} onClose=\${handleCloseModal} onSave=\${handleSaveTab} initialData=\${editingTab} allTags=\${allTags} />

                  <\${DuplicateTabsModal}
                      isOpen=\${isDedupeModalOpen}
                      onClose=\${() => setIsDedupeModalOpen(false)}
                      duplicateGroups=\${duplicateGroups}
                      onDeleteSelected=\${handleBatchDelete}
                  />
              </div>
          \`;
      }

      function App() {
          return html\`
              <main class="flex-1 w-full max-w-[1600px] mx-auto p-6 lg:p-10 flex flex-col gap-8">
                  <\${Clock} />
                  <\${TabManager} />
              </main>
          \`;
      }

      render(html\`<\${App} />\`, document.getElementById('app'));
  </script>
</body>

</html>`;

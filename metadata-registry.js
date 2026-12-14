'use strict';
/* Portal metadata registry: returns the active metadata package of an app.
   M2: the packaged default (metadata-defaults.js). Overrides, versions and change history come in M5. */
(function(root){
 const defaults=app=>(root.PortalMetadataDefaults||{})[app]||null;
 function active(app){const p=defaults(app);if(!p)throw Error('메타데이터 패키지가 없습니다: '+app);return p}
 root.PortalMetadata=Object.freeze({package:active,definitions:app=>active(app).definitions});
})(typeof globalThis!=='undefined'?globalThis:this);

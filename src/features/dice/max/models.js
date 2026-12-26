// Static URL imports let Vite fingerprint the models. The viewer fetches
// only the GLB or pair in use. Reuse the two approved masters as-is.
import t3 from './t3.glb?url';
import t4 from './t4.glb?url';
import t6 from './t6.glb?url';
import t8 from './t8.glb?url';
import t10 from '../initiative/t10.glb?url';
import t12 from './t12.glb?url';
import t20 from '../../../../dev-tests/emerald-118/emerald.glb?url';
import tens from './t100-tens.glb?url';
import ones from './t100-ones.glb?url';
import f3 from './t3.json' with {type:'json'};
import f4 from './t4.json' with {type:'json'};
import f6 from './t6.json' with {type:'json'};
import f8 from './t8.json' with {type:'json'};
import f10 from '../initiative/t10-faces.json' with {type:'json'};
import f12 from './t12.json' with {type:'json'};
import f20 from '../../../../dev-tests/emerald-118/faces.json' with {type:'json'};
import ft from './t100-tens.json' with {type:'json'};
import fo from './t100-ones.json' with {type:'json'};

export const models={
  3:[[t3,f3]],4:[[t4,f4]],6:[[t6,f6]],8:[[t8,f8]],
  10:[[t10,f10]],12:[[t12,f12]],20:[[t20,f20]],
  100:[[tens,ft],[ones,fo]]
};

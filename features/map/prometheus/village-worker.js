import {villagePacket} from './village-packet.js';

self.onmessage=({data})=>{
  const {packet,transfers}=villagePacket(data);
  self.postMessage(packet,transfers);
};

import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

export type PickedPlace = { name: string; latitude: number; longitude: number };
type Props = { visible: boolean; onClose: () => void; onPick: (place: PickedPlace) => void };

export default function MapPicker({ visible, onClose, onPick }: Props) {
  const html = useMemo(() => {
    const key = process.env.EXPO_PUBLIC_AMAP_KEY || '';
    const securityCode = process.env.EXPO_PUBLIC_AMAP_SECURITY_CODE || '';
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>
      html,body,#map{margin:0;width:100%;height:100%;font-family:system-ui}#map{position:absolute;inset:0}
      .search{position:absolute;z-index:2;top:12px;left:12px;right:12px;display:flex;gap:8px;background:white;border-radius:13px;padding:8px;box-shadow:0 3px 18px #0002}
      .search input{flex:1;min-width:0;border:0;outline:0;font-size:15px;padding:4px 6px}.search button,.result{border:0;background:#111111;color:white;border-radius:9px;padding:9px 12px;font-size:14px}
      #results{position:absolute;z-index:3;top:66px;left:12px;right:12px;background:white;border-radius:12px;box-shadow:0 3px 18px #0002;overflow:hidden;display:none;max-height:40%;overflow-y:auto}
      .result{display:block;width:100%;text-align:left;background:white;color:#111111;border-radius:0;border-bottom:1px solid #eee;padding:12px 14px}.result small{display:block;color:#858585;margin-top:4px}
      .hint{position:absolute;z-index:2;bottom:86px;left:12px;right:12px;text-align:center;background:white;border-radius:12px;padding:10px;box-shadow:0 3px 18px #0002;color:#555555;font-size:13px}
      .pick{position:absolute;z-index:2;bottom:18px;left:16px;right:16px;border:0;border-radius:14px;background:#111111;color:white;padding:16px;font-size:16px}.pick:disabled{opacity:.5}
    </style><script>window._AMapSecurityConfig={securityJsCode:${JSON.stringify(securityCode)}}</script><script src="https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}&plugin=AMap.Geocoder,AMap.PlaceSearch"></script></head><body>
      <div id="map"></div><div class="search"><input id="keyword" placeholder="搜索地点" enterkeyhint="search"><button onclick="searchPlace()">搜索</button></div><div id="results"></div>
      <div class="hint">搜索地点，或拖动地图选择大概位置</div><button id="pick" class="pick" onclick="choose()" disabled>选择此地图位置</button>
      <script>
        let map,marker,geo,placeSearch,selectedSearchPoi=false,place=null;
        const results=document.getElementById('results');
        const pickButton=document.getElementById('pick');
        if(window.AMap){
          map=new AMap.Map('map',{zoom:15,center:[121.4737,31.2304]});
          marker=new AMap.Marker({position:map.getCenter()});map.add(marker);geo=new AMap.Geocoder();placeSearch=new AMap.PlaceSearch({pageSize:8,city:'全国'});
          function resolve(){const pos=map.getCenter();marker.setPosition(pos);const selection={name:'地图所选位置',latitude:pos.lat,longitude:pos.lng};if(selectedSearchPoi){place={...place,latitude:pos.lat,longitude:pos.lng}}else{place=selection;geo.getAddress(pos,(s,r)=>{if(s==='complete'&&r.regeocode){place={...selection,name:r.regeocode.pois?.[0]?.name||r.regeocode.addressComponent?.district||'地图所选位置'}}})}pickButton.disabled=!place}
          map.on('moveend',resolve);map.on('dragstart',()=>{selectedSearchPoi=false;place=null;pickButton.disabled=true});map.on('complete',resolve);
        }
        function searchPlace(){const input=document.getElementById('keyword');const keyword=input.value.trim();if(!keyword||!placeSearch)return;results.replaceChildren();results.style.display='block';const waiting=document.createElement('div');waiting.className='result';waiting.textContent='搜索中…';results.appendChild(waiting);placeSearch.search(keyword,(status,result)=>{results.replaceChildren();if(status!=='complete'||!result.poiList?.pois?.length){const empty=document.createElement('div');empty.className='result';empty.textContent='没有找到地点，请换个关键词';results.appendChild(empty);return}result.poiList.pois.forEach(poi=>{const row=document.createElement('button');row.className='result';const name=document.createElement('span');name.textContent=poi.name||'未命名地点';row.appendChild(name);const address=document.createElement('small');address.textContent=poi.address||poi.cityname||'';row.appendChild(address);row.onclick=()=>{const pos=poi.location;if(!pos)return;selectedSearchPoi=true;place={name:poi.name||'地图所选位置',latitude:pos.lat,longitude:pos.lng};pickButton.disabled=false;map.setZoom(17);map.setCenter(pos);marker.setPosition(pos);results.style.display='none'};results.appendChild(row)})})}
        document.getElementById('keyword').addEventListener('keydown',event=>{if(event.key==='Enter')searchPlace()});
        function choose(){if(place)window.ReactNativeWebView?.postMessage(JSON.stringify(place))}
      </script></body></html>`;
  }, []);
  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
    <View style={styles.root}><View style={styles.top}><Text style={styles.heading}>选择地图位置</Text><Pressable onPress={onClose}><Text style={styles.close}>关闭</Text></Pressable></View>
      <WebView source={{ html }} onMessage={event => { try { onPick(JSON.parse(event.nativeEvent.data)); onClose(); } catch { /* ignore malformed map payload */ } }} />
      {!process.env.EXPO_PUBLIC_AMAP_KEY && <View style={styles.note}><Text style={styles.noteText}>请在 mobile/.env 配置高德地图 Web 服务 Key 后使用地图选点。</Text></View>}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#f7f7f7' }, top: { height: 56, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, heading: { fontSize: 17, fontWeight: '700', color: '#111111' }, close: { color: '#111111', fontWeight: '600' }, note: { padding: 12, backgroundColor: '#f2f2f2' }, noteText: { color: '#444444', textAlign: 'center' } });

import csv,collections,json,math,sys
D=sys.argv[1]; OUT=sys.argv[2]
rd=lambda f:list(csv.DictReader(open(f'{D}/{f}',encoding='utf-8-sig')))
routes=rd('routes.txt'); trips={r['trip_id']:r for r in rd('trips.txt')}
stops={r['stop_id']:r for r in rd('stops.txt')}
def sec(s):
    if not s: return None
    h,m,x=s.split(':'); return int(h)*3600+int(m)*60+int(x)
st=collections.defaultdict(list)
for r in rd('stop_times.txt'):
    a,d=sec(r['arrival_time']),sec(r['departure_time'])
    if a is None: a=d
    if d is None: d=a
    if a is None: continue
    st[r['trip_id']].append((int(r['stop_sequence']),r['stop_id'],a,d))
for v in st.values(): v.sort()
def hav(a,b):
    la1,lo1,la2,lo2=map(math.radians,(float(a['stop_lat']),float(a['stop_lon']),float(b['stop_lat']),float(b['stop_lon'])))
    h=math.sin((la2-la1)/2)**2+math.cos(la1)*math.cos(la2)*math.sin((lo2-lo1)/2)**2
    return 6371*2*math.asin(math.sqrt(h))
def match(seq,canon):
    best=None
    for s in [i for i,c in enumerate(canon) if c==seq[0]]:
        pos=[s]; ok=True
        for sid in seq[1:]:
            try: pos.append(canon.index(sid,pos[-1]+1))
            except ValueError: ok=False;break
        if ok and (best is None or pos[-1]-pos[0]<best[-1]-best[0]): best=pos
    return best
DEF={'5':'D9508F','6':'4E9F50'}
out=[]
for r in routes:
    rid=r['route_id']; tids=[t for t in trips if trips[t]['route_id']==rid and t in st]
    canon=[s[1] for s in max((st[t] for t in tids if trips[t]['direction_id']=='0'),key=len)]
    km=[0]
    for a,b in zip(canon,canon[1:]): km.append(km[-1]+hav(stops[a],stops[b]))
    sv=sorted({trips[t]['service_id'] for t in tids})
    days={'wd':'0','hd':'1'} if '1' in sv else {'wd':'0','sa':'2','hd':'3'}  # 都電は土曜と日曜・祝日が別ダイヤ
    hs=[]; o={'id':rid,'name':r['route_long_name'],'color':'#'+(r['route_color'] or DEF[rid]),
       'stops':[[stops[s]['stop_name'],round(k,3),round(float(stops[s]['stop_lat']),5),round(float(stops[s]['stop_lon']),5)] for s,k in zip(canon,km)],'hs':hs}   # 駅名, 起点からのkm, 緯度, 経度
    fail=0
    for key,sid in days.items():
        L=[]
        for t in tids:
            T=trips[t]
            if T['service_id']!=sid: continue
            rows=st[t]; seq=[x[1] for x in rows]
            if T['direction_id']=='0': pos=match(seq,canon)
            else:
                p=match(seq,canon[::-1]); pos=p and [len(canon)-1-i for i in p]
            if not pos or len(rows)<2: fail+=1; continue
            h=T['trip_headsign']
            if h not in hs: hs.append(h)
            ex=1 if abs(pos[-1]-pos[0])+1>len(pos) else 0
            a=[int(T['direction_id']),hs.index(h),ex,pos[0],rows[0][2]//30,(rows[0][3]-rows[0][2])//30]
            for i in range(1,len(rows)):
                a+= [pos[i]-pos[i-1],(rows[i][2]-rows[i-1][3])//30,(rows[i][3]-rows[i][2])//30]
            L.append(a)
        L.sort(key=lambda a:a[4]); o[key]=L
    print(rid,o['name'],len(canon),'stops',round(km[-1],1),'km',len(o['wd']),len(o.get('sa',[])),len(o['hd']),'fail',fail,'express',sum(a[2] for a in o['wd']),file=sys.stderr)
    out.append(o)
with open(OUT,'w',encoding='utf-8') as f:
    f.write('[\n'+',\n'.join(json.dumps(o,ensure_ascii=False,separators=(',',':')) for o in out)+'\n]\n')

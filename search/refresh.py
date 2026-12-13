import json, time, pathlib, urllib.request, urllib.parse, xml.etree.ElementTree as ET, email.utils
out=pathlib.Path(__file__).parent/'data'
out.mkdir(exist_ok=True)
def get(path, **params):
    url='https://trends.google.com/'+path+'?'+urllib.parse.urlencode(params)
    with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (compatible; CIVFM Searchlight)'}),timeout=16) as r:
        return r.read().decode()
def api(path,req,**params):
    raw=get('trends/api/'+path,hl='en-US',tz=0,req=json.dumps(req,separators=(',',':')),**params)
    return json.loads(raw[raw.index('{'):])
def collect(pair):
    country,source=pair
    try:
        path=out/f'{country}-{source}.json'
        if path.exists():
            saved=json.loads(path.read_text())
            if saved.get('rows') and time.time()-saved['at']<(3300 if source=='google' else 20700):
                return
        rows=[]
        if source=='google':
            for i in ET.fromstring(get('trending/rss',geo=country)).findall('./channel/item'):
                t=email.utils.parsedate_to_datetime(i.findtext('pubDate')).timestamp()
                if 0<=time.time()-t<86400:rows.append([i.findtext('title'),i.findtext('{*}approx_traffic'),t])
        else:
            result=api('explore',{'comparisonItem':[{'keyword':'','geo':country,'time':'now 7-d'}],'category':0,'property':'youtube'})
            w=next(w for w in result['widgets'] if w['id'].startswith('RELATED_QUERIES'))
            items=api('widgetdata/relatedsearches',w['request'],token=w['token'])['default']['rankedList']
            rows=[[r['query'],r['formattedValue'],time.time()] for r in items[1]['rankedKeyword']]
        if rows:
            (out/f'{country}-{source}.json').write_text(json.dumps({'at':int(time.time()),'rows':rows},ensure_ascii=False))
        print(country,source,len(rows))
    except Exception as e:
        print(country,source,type(e).__name__,getattr(e,'code',''))
        if getattr(e,'code',None)==429:
            return 'limited'
    time.sleep(1)
if __name__=='__main__':
    cooldown=out/'youtube-retry.json'
    retry=json.loads(cooldown.read_text()) if cooldown.exists() else {}
    if time.time()>=retry.get('after',0):
        markets='US GB CA AU NZ IE VN'.split()
        start=retry.get('start',0)
        for i in range(len(markets)):
            pos=(start+i)%len(markets)
            if collect((markets[pos],'youtube'))=='limited':
                cooldown.write_text(json.dumps({'after':int(time.time())+21600,'start':(pos+1)%len(markets)}))
                break
    for c in 'US GB CA AU NZ IE VN DE FR IN JP BR ES IT MX KR NL ZA ID PH TH PL TW TR AR CH SE SG MY PT'.split():
        if collect((c,'google'))=='limited':break

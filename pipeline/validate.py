import pickle, numpy as np, collections
from common import *; from fstats import *; from tables import *
B=pickle.load(open(BUILD+'stage_b.pkl','rb')); R=pickle.load(open(BUILD+'refs.pkl','rb'))
people=B['people']; ref=R['ref_counts']; block=R['block']
# ---- trait frequencies by group
groups=collections.defaultdict(list)
for p in people: groups[p['group']].append(p)
def freq(label,k):
    a=n=0
    for p in groups.get(label,[]):
        c=p['traits'][k]
        if c=='-': continue
        if p['diploid']: a+=int(c); n+=2
        else: a+=int(c)//2; n+=1
    return (a/n if n else float('nan')), n
labels=['YRI','Mbuti','CEU','FIN','TSI','CHB','JPT','ITU','PJL','Papuan','Karitiana','LWK','Turkey_N','Serbia_IronGates_Mesolithic','Russia_Samara_EBA_Yamnaya','England_MIA','England_N']
print(' '*12+' '.join(f'{l[:7]:>7}' for l in labels))
for k,t in enumerate(TRAITS):
    print(f'{t[0]:12}'+' '.join(f'{freq(l,k)[0]:7.2f}' for l in labels))
print('n: '+' '.join(f'{freq(l,0)[1]:7d}' for l in labels))
# ---- height
print('\nheight score: mean, sd, n')
for l in ['CEU','FIN','TSI','GBR','IBS','YRI','LWK','Dinka','CHB','JPT','ITU','PEL','Karitiana','Papuan','Sardinian','Turkey_N','Serbia_IronGates_Mesolithic','Russia_Samara_EBA_Yamnaya','Czechia_EBA_CordedWare','England_N','England_BellBeaker','England_MIA','England_Saxon','Sweden_Viking','Spain_C','Austria_N_LBK','Austria_Avar']:
    v=[p['height'] for p in groups.get(l,[]) if p['height'] is not None]
    if v: print(f'  {l:32} {np.mean(v):+.2f} {np.std(v):.2f} {len(v)}')
print('with score', sum(p['height'] is not None for p in people))
# ---- experiments on the deep panel
T=[('f4','chimp neanderthal yoruba french'),('f4','chimp neanderthal yoruba han'),('f4','chimp neanderthal mbuti papuan'),('f4','chimp neanderthal french han'),('f4','chimp denisovan han papuan'),('f4','chimp denisovan french han'),
 ('f4','mbuti yamnaya britain_n britain_beaker'),('f4','mbuti yamnaya anatolia_n french'),('f4','mbuti whg anatolia_n britain_n'),('f4','mbuti anatolia_n whg sardinian'),('f4','mbuti britain_n britain_beaker britain_iron'),
 ('f4','mbuti england_saxon britain_iron english'),('f4','mbuti vikings britain_iron english'),('f4','mbuti ma1 han karitiana'),('f4','mbuti karitiana sardinian french'),('f4','mbuti ma1 sardinian french'),('f4','mbuti ma1 whg ehg'),
 ('f3','french sardinian karitiana'),('f3','french anatolia_n yamnaya'),('f3','yamnaya ehg chg'),('f3','yamnaya ehg iran_n'),('f3','punjabi onge yamnaya'),('f3','punjabi telugu yamnaya'),('f3','telugu onge iran_n'),('f3','swat indus_periphery sintashta'),
 ('f3','vanuatu_recent lapita papuan'),('f4','mbuti papuan lapita vanuatu_recent'),('f4','mbuti han lapita vanuatu_recent'),('f3','japanese jomon han'),('f3','japanese jomon yangshao'),('f4','mbuti jomon han japanese'),
 ('f4','mbuti mota yoruba french'),('f4','chimp french mota luhya'),('f4','chimp french mota kenya_pastoral'),('f3','kenya_pastoral mota levant_n'),('f3','luhya yoruba kenya_pastoral'),
 ('f4','mbuti anzick han karitiana'),('f4','mbuti anzick karitiana mayan'),('f4','mbuti onge karitiana mayan'),('f4','mbuti papuan karitiana mayan'),('f4','mbuti ustishim french han'),('f4','mbuti tianyuan french han'),('f4','mbuti sunghir french han'),
 ('f4','mbuti rome etruscan french'),('f4','mbuti levant_n etruscan rome'),('f4','mbuti druze etruscan rome'),('f3','rome etruscan druze'),('f3','english britain_iron england_saxon'),('f4','mbuti iran_n anatolia_n levant_n'),('f4','mbuti afanasievo yamnaya corded_ware'),('f4','mbuti yamnaya afanasievo sintashta'),('f4','mbuti anatolia_n yamnaya sintashta'),
 ('f3','finnish french amur_n'),('f4','mbuti amur_n french finnish'),('f4','mbuti taforalt yoruba natufian'),('f4','chimp natufian yoruba taforalt'),('f3','corded_ware yamnaya lbk'),('f3','britain_beaker yamnaya britain_n'),('f3','lbk anatolia_n whg'),('f3','mayan karitiana french'),('f3','caribbean karitiana french')]
for kind,s in T:
    names=s.split(); ps=[ref[n] for n in names]
    r={'f4':f4,'f3':f3}[kind](*ps,block)
    print(f'{kind}({", ".join(names)}) = {r[0]:+.5f}  Z {r[2]:+.1f}  n {r[3]}')
print()
names=['whg','ehg','chg','anatolia_n','iran_n','levant_n','natufian','french','han','yoruba','sardinian','english','punjabi','karitiana','papuan','yamnaya','japanese']
print(' '*11+' '.join(f'{n[:7]:>7}' for n in names))
for a in names:
    print(f'{a:11}'+' '.join(('   -   ' if a==b else f'{fst(ref[a],ref[b],block)[0]:7.3f}') for b in names))

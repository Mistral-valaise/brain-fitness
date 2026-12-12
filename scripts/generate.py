import random,json
random.seed(937)
I=range(81)
units=[[i for i in I if f(i)==j] for f in (lambda i:i//9,lambda i:i%9,lambda i:i//27*3+i%9//3) for j in range(9)]
P=[set().union(*(u for u in units if i in u))-{i} for i in I]
def solve(b,grade=0):
 b=b.copy()
 while 0 in b:
  c={i:set(range(1,10))-{b[j] for j in P[i]} for i in I if not b[i]}
  m=min(c,key=lambda i:len(c[i]))
  if not c[m]:return [],0
  if len(c[m])==1:b[m]=c[m].pop();continue
  h=next(((s[0],n) for u in units for n in range(1,10) if len(s:=[i for i in u if i in c and n in c[i]])==1),None)
  if h:b[h[0]]=h[1];grade=max(1,grade);continue
  out=[]
  for n in c[m]:
   b[m]=n;out+=solve(b)[0]
   if len(out)>1:break
  return out,2
 return [b],grade
def fmt(b):return ''.join(map(str,b))
games=[[],[],[]]
while min(map(len,games))<5:
 def groups():return [3*a+b for a in random.sample(range(3),3) for b in random.sample(range(3),3)]
 r=groups();c=groups()
 b=[(3*x+x//3+y)%9+1 for x in r for y in c]
 sol=fmt(b)
 used=set()
 for i in random.sample(list(I),81):
  old=b[i];b[i]=0
  solutions,g=solve(b)
  if len(solutions)!=1:b[i]=old
  elif g not in used and len(games[g])<5 and b.count(0)>=[36,44,49][g]:
   games[g].append([fmt(b),sol]);used.add(g)
   break
print('export const puzzles = '+json.dumps(games))

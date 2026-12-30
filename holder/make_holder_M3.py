"""Prepravlja tudji "pen mount V7.stl" (Printables 805521) da steze M3 srafom umesto M5.

    pip install trimesh numpy shapely manifold3d scipy networkx
    python make_holder_M3.py "pen mount V7.stl" drzac.stl drzac_za_stampu.stl            bez matice, sraf sece navoj u plastici
    python make_holder_M3.py "pen mount V7.stl" drzac.stl drzac_za_stampu.stl --matica   zljeb za M3 maticu

Mere su u mm, u koordinatama originala. Drugi fajl je vec okrenut za stampu, bez podrske."""
import trimesh, numpy as np, sys
from shapely.geometry import Polygon, Point, box
from trimesh.creation import extrude_polygon as ext, cylinder
CX, CY, SZ = 16., -10., -16.2        # osa markera, visina srafa
NUT_AF, NUT_T = 5.8, 2.8             # M3 matica 5.5 x 2.4 + zazor
NUT = '--matica' in sys.argv
SCREW_D = 3.4 if NUT else 2.8         # prolaz za M3, ili rupa u koju M3 sece navoj
X_NUT, X_END = 23.8, 29.8            # pocetak zljeba matice, kraj ojacanja
HW = 6.0                             # pola sirine ojacanja
def bx(x0,x1,y0,y1,z0,z1):
    b=trimesh.creation.box((x1-x0,y1-y0,z1-z0)); b.apply_translation(((x0+x1)/2,(y0+y1)/2,(z0+z1)/2)); return b
def xcyl(d,x0,x1):
    c=cylinder(d/2,x1-x0,sections=64); c.apply_transform(trimesh.transformations.rotation_matrix(np.pi/2,(0,1,0))); c.apply_translation(((x0+x1)/2,CY,SZ)); return c
U=lambda *a: trimesh.boolean.union(a,engine='manifold'); D=lambda a,*b: trimesh.boolean.difference((a,)+b,engine='manifold')
src=trimesh.load(sys.argv[1])
# 1) ukloni staru M5 cev, zatvori zadnju M5 rupu
m=D(src, bx(25.99,40,CY-5,CY+5,SZ-5,SZ+5))
m=U(m, bx(7,11.9,CY-3.5,CY+3.5,SZ-3.5,SZ+3.5))
# 2) ojacanje: profil u XZ, 45 stepeni ka +Z (tampa se naopacke, bez podrske)
prof=Polygon([(18,SZ-HW),(X_END,SZ-HW),(X_END,SZ+4),(18,SZ+4+(X_END-18))])
b=ext(prof,2*HW)                      # XY->XZ
T=np.array([[1,0,0,0],[0,0,-1,CY+HW],[0,1,0,0],[0,0,0,1.]]); b.apply_transform(T)
m=U(m,b)
# 3) otvor markera: krug 12 + tangentni V-zljeb od 90 stepeni ka -X, zaravnjen na x=9
r=6.; t=r/np.sqrt(2); apex=CX-r*np.sqrt(2)
hole=Point(CX,CY).buffer(r,64).union(Polygon([(CX-t,CY-t),(apex,CY),(CX-t,CY+t),(CX,CY)]).intersection(box(9,-30,30,10)))
hole=hole.buffer(.001).simplify(.002)
h=ext(hole,60); h.apply_translation((0,0,-45))
# 4) rupa za sraf + zljeb za maticu, otvoren ka -Y (spolja)
nut=bx(X_NUT,X_NUT+NUT_T,CY-HW-1,CY+3.5,SZ-NUT_AF/2,SZ+NUT_AF/2)
print("hole",hole.geom_type,h.is_volume,"m",m.is_volume,m.is_watertight,m.is_winding_consistent)
m.merge_vertices()
m=D(m,h,xcyl(SCREW_D,18,X_END+1),*([nut] if NUT else []))
m.merge_vertices(); m.export(sys.argv[2])
p=m.copy(); p.apply_transform(trimesh.transformations.rotation_matrix(np.pi,(1,0,0))); p.apply_translation(-np.array([p.bounds.mean(0)[0],p.bounds.mean(0)[1],p.bounds[0][2]]))
p.export(sys.argv[3])
print('wt',m.is_watertight,'bodies',m.body_count,'ext',m.extents,'vol cm3',m.volume/1000)
# prepusti u polozaju za stampu
n=p.face_normals; low=p.triangles[:,:,2].min(1)>.05; o=(n[:,2]<-0.72)&low
print('overhang mm2',p.area_faces[o].sum()); 
for i in np.where(o)[0]:
    if p.area_faces[i]>1: print(' ',np.round(p.triangles_center[i],1),round(p.area_faces[i],1))
for d in (8,9,10,11,11.8):
    c=CX-6*np.sqrt(2)+d/2*np.sqrt(2); pen=Point(c,CY).buffer(d/2-.02,64)
    print('marker',d,'osa x=%.2f'%c,'sece zid:%.3f'%pen.difference(hole).area,'min duzina srafa %.1f'%(X_END-(c+d/2)))

// Coordinates are pixels in the 1536 × 1024 original four-wall painting.
// Each elevation is one opaque indexed mesh. Fronts and returns sample the very
// same atlas as the plaster, so even small fruit, lace and grain stay registered.
function paintedWall(T, face, span, height) {
  const positions = [], uvs = [], colors = [], indices = []
  const ox = face % 2 * 768, oy = Math.floor(face / 2) * 512
  function vertex(x, y, depth, shade = 1, tx = x, ty = y) {
    positions.push(((x - ox) / 768 - .5) * span, (.5 - (y - oy) / 512) * height, depth)
    uvs.push(Math.max(ox + .5, Math.min(ox + 767.5, tx)) / 1536,
      1 - Math.max(oy + .5, Math.min(oy + 511.5, ty)) / 1024)
    colors.push(shade, shade, shade)
    return positions.length / 3 - 1
  }
  // A ruled surface with independently traced rows. Its outside edge returns
  // to the support, hiding the original footprint from every interior angle.
  function surface(rows, columns, profile, support = 0) {
    const border = [], grid = []
    rows.forEach(([y, left, right], r) => {
      const row = []
      for (let c = 0; c <= columns; c++) {
        const u = c / columns, x = left + (right - left) * u
        const [z, dy = 0] = profile(u, r, x, y)
        row.push(vertex(x, y + dy, z))
        if (r && c) {
          const a = grid[r-1][c-1], b = grid[r-1][c]
          indices.push(a, row[c-1], b, b, row[c-1], row[c])
        }
      }
      grid.push(row)
    })
    if (support === null) return
    border.push(...grid[0])
    for (let i = 1; i < grid.length; i++) border.push(grid[i][columns])
    border.push(...grid[grid.length-1].slice(0, columns).reverse())
    for (let i = grid.length-2; i > 0; i--) border.push(grid[i][0])
    closeEdges(border, support)
  }
  function closeEdges(border, support) {
    const foot = border.map(i => {
      const j = positions.length / 3
      positions.push(positions[3*i], positions[3*i+1], support)
      uvs.push(uvs[2*i], uvs[2*i+1])
      colors.push(.76,.76,.76)
      return j
    })
    for (let j = 0; j < border.length; j++) {
      const k = (j+1) % border.length
      indices.push(border[j], border[k], foot[j], border[k], foot[k], foot[j])
    }
  }
  // Narrow bevel bands and rounded domes follow the painted silhouettes.
  function relief(outline, rings, support = 0) {
    const cx = outline.reduce((s,p)=>s+p[0],0)/outline.length
    const cy = outline.reduce((s,p)=>s+p[1],0)/outline.length
    let previous
    for (const [scale,z] of rings) {
      const ring = outline.map(([x,y])=>vertex(cx+(x-cx)*scale,cy+(y-cy)*scale,z))
      if (!previous) closeEdges(ring,support)
      else for (let i=0;i<ring.length;i++) {
        const j=(i+1)%ring.length
        indices.push(previous[i],ring[i],previous[j],previous[j],ring[i],ring[j])
      }
      previous=ring
    }
    const contour=outline.map(([x,y])=>new T.Vector2(x,-y))
    for (const triangle of T.ShapeUtils.triangulateShape(contour,[]))
      indices.push(...triangle.map(i=>previous[i]))
  }
  function plank(l,t,r,b,z,base=0) {
    const cut=Math.min(2,(r-l)/5,(b-t)/5)
    relief([[l+cut,t],[r-cut,t],[r,t+cut],[r,b-cut],[r-cut,b],[l+cut,b],[l,b-cut],[l,t+cut]],
      [[1,z-.003],[.985,z]],base)
  }
  function oval(x,y,rx,ry,z,base=0) {
    const n=Math.max(12,Math.min(52,Math.ceil(Math.max(rx,ry)*1.3)))
    const points=Array.from({length:n},(_,i)=>[x+rx*Math.cos(i*2*Math.PI/n),y+ry*Math.sin(i*2*Math.PI/n)])
    relief(points,[[1,base+(z-base)*.30],[.91,base+(z-base)*.68],[.68,base+(z-base)*.88],[.28,z]],base)
  }
  function rounded(rows,z,rise,base=0) {
    surface(rows,16,u=>[z+rise*Math.sin(Math.PI*u)],base)
  }
  function rail(y) {
    surface([[y,ox,ox+768],[y+3,ox,ox+768],[y+8,ox,ox+768],[y+12,ox,ox+768],[y+16,ox,ox+768]],1,
      (_,r)=>[[.002,.014,.022,.017,.004][r]])
  }
  surface([[oy,ox,ox+768],[oy+512,ox,ox+768]],1,()=>[0],null)
  rail(face<2?357:869)
  rail(face<2?484:996)
  if (face===0) {
    for (const [l,r] of [[76,372],[424,697]]) {
      for (const x of [l+18,r-35]) rounded([[161,x-6,x+7],[198,x-5,x+5],[205,x-3,x+4]],.018,.036)
      plank(l,146,r,165,.139)
    }
    for (const [cx,top,half] of [[129,85,43],[192,106,22],[462,113,25],[555,115,20]]) {
      const h=146-top
      rounded([[top,cx-half*.25,cx+half*.25],[top+h*.16,cx-half*.64,cx+half*.66],
        [top+h*.78,cx-half*.90,cx+half*.91],[142,cx-half,cx+half],[146,cx-half*.97,cx+half*.97]],.038,.083)
    }
    relief([[242,86],[250,80],[261,79],[273,85],[278,97],[275,111],[264,126],[243,144],
      [226,131],[213,114],[208,99],[212,87],[223,80],[233,80]],[[1,.036],[.91,.061],[.72,.079],[.36,.089]])
    const petals=Array.from({length:72},(_,i)=>{
      const a=i*Math.PI/36, ripple=1+.035*Math.cos(a*12)
      return [512+40*ripple*Math.cos(a),103+41*ripple*Math.sin(a)]
    })
    relief(petals,[[1,.035],[.91,.052],[.72,.077],[.36,.09]])
    for(const [x,y] of [[129,78],[242,74],[512,55]]) oval(x,y,6,7,.03)
    for (const [cx,top,half] of [[304,74,24],[349,95,19],[602,80,22],[650,72,24]]) {
      rounded([[top+9,cx-half*.65,cx+half*.68],[top+18,cx-half*.74,cx+half*.75],
        [top+26,cx-half,cx+half],[140,cx-half*.95,cx+half*.95],[146,cx-half*.78,cx+half*.78]],.025,.093)
      rounded([[top,cx-half*.68,cx+half*.68],[top+2,cx-half*.86,cx+half*.86],
        [top+8,cx-half*.9,cx+half*.9],[top+13,cx-half,cx+half]],.052,.061)
    }
    for (const [cx,cy,rx,ry] of [[75,130,17,16],[692,129,19,17],[70,99,17,11],[43,94,14,11],
      [31,114,12,9],[49,136,12,15],[31,156,10,14],[52,163,11,12],[32,184,10,12],
      [59,198,10,10],[39,214,9,12],[52,235,7,10],[47,249,7,9],[687,79,12,13],
      [712,84,13,10],[726,101,12,10],[706,119,12,13],[731,136,12,12],[707,152,11,12],
      [737,159,10,12],[710,177,10,12],[728,192,11,12],[707,216,8,10],[719,236,8,10],[710,257,7,9]])
      oval(cx,cy,rx,ry,.047)
  } else if (face===1) {
    // Arched honey-oak casing; the open centre is the original garden.
    const arch=(x,rx,ry)=>145-ry*Math.sqrt(Math.max(0,1-Math.pow((x-1153)/rx,2)))
    const outer=[], inner=[]
    for (let i=0;i<=64;i++) {
      const a=Math.PI*i/64
      outer.push([1153-255*Math.cos(a),145-145*Math.sin(a)])
      inner.push([1153-227*Math.cos(a),145-116*Math.sin(a)])
    }
    const ring=[outer.map(p=>vertex(...p,.040)),inner.map(p=>vertex(...p,.043))]
    for(let i=0;i<64;i++) indices.push(ring[0][i],ring[1][i],ring[0][i+1],ring[0][i+1],ring[1][i],ring[1][i+1])
    closeEdges(ring[0].concat(ring[1].slice().reverse()),0)
    plank(898,144,926,371,.041); plank(1380,144,1408,372,.044)
    for(const [x,w] of [[993,8],[1069,7],[1153,24],[1237,7],[1312,8]]) plank(x-w/2,arch(x,227,116),x+w/2,369,x===1153?.052:.029)
    plank(935,117,1370,125,.032); plank(927,205,1379,214,.033)
    plank(894,371,1413,384,.104)
    plank(914,242,1391,248,.089)
    for(const x of [915,1392]) oval(x,245,6,7,.106)
    for(const [l,r] of [[919,1138],[1180,1388]]) {
      const mid=(l+r)/2
      surface([[234,l+5,r-6],[243,l+5,r-6],[251,l+4,r-6],[281,l+3,r-4],
        [326,l+1,r-1],[347,l,r],[358,l-1,r+1]],56,(u,row,x)=>{
        const wave=Math.sin(u*Math.PI*18+(x-mid)*row*.00065)
        return [.09+.014*wave+.006*Math.cos(u*37+row*.31),row===6?3*wave:row===0?-1.7*wave:0]
      })
    }
  } else if (face===2) {
    plank(40,576,261,585,.049)
    for(const x of [40,260]) oval(x,580,10,12,.068)
    for(const [cx,half,end] of [[79,48,759],[151,44,762],[223,42,755]]) {
      rounded([[586,cx-3,cx+3],[613,cx-7,cx+6],[631,cx-8,cx+7],[658,cx-18,cx+16],
        [690,cx-half*.8,cx+half*.85],[711,cx-half,cx+half],[731,cx-half*.6,cx+half*.72],[end,cx-4,cx+3]],.016,.048)
      oval(cx,623,17,7,.073)
    }
    oval(339,673,54,74,.047); oval(339,672,45,63,.050,.039)
    for (const [l,t,r,b] of [[401,552,487,655],[404,670,503,782]]) {
      plank(l+4,t+4,r-4,b-4,.022)
      plank(l,t,r,t+7,.044); plank(l,b-7,r,b,.044)
      plank(l,t+7,l+7,b-7,.043); plank(r-7,t+7,r,b-7,.043)
    }
    plank(535,594,729,601,.049)
    for(const x of [535,730]) oval(x,598,10,12,.071)
    for(const [x,bottom] of [[555,677],[594,674],[632,704],[664,703],[706,653]]) {
      oval(x,608,4,13,.057)
      rounded([[617,x-3,x+3],[627,x-5,x+5],[bottom,x-3,x+3]],.040,.020)
    }
    oval(555,716,19,38,.058); oval(595,699,26,27,.089)
    oval(633,721,14,15,.064); plank(650,711,679,749,.054)
    oval(706,688,34,37,.091)
  } else {
    // Door panel, glazing bars, lip, hinges and round brass knob occupy
    // independent depths; the flower garden stays behind the glazing.
    plank(944,545,1204,1023,.019)
    plank(945,551,969,1023,.055); plank(1178,551,1203,1023,.055)
    plank(936,526,1213,538,.076); plank(940,538,1208,554,.059)
    plank(971,556,1177,586,.034); plank(971,584,997,1022,.036)
    plank(1153,584,1177,1022,.037); plank(995,773,1155,826,.036)
    for(const x of [1047,1102]) plank(x-3,588,x+3,773,.033)
    plank(997,673,1153,679,.034)
    for(const [l,r] of [[998,1060],[1087,1152]]) {
      plank(l,827,r,836,.036); plank(l,953,r,966,.034)
      plank(l,836,l+8,953,.035); plank(r-8,836,r,953,.035)
    }
    for(const y of [601,775,941]) plank(968,y,974,y+34,.058)
    oval(1160,800,12,13,.073,.035); oval(1161,798,9,10,.104,.065)
    plank(1258,585,1488,619,.058)
    for(const x of [1297,1333,1371,1411,1453]) oval(x,600,4,7,.083,.052)
    for(const [cx,half,hem] of [[1296,41,852],[1370,44,854],[1452,46,853]]) {
      for (const sign of [-1,1]) {
        const at=n=>cx+sign*n
        surface([[600,at(2)-1.5,at(2)+1.5],[624,at(6)-2,at(6)+2],
          [665,at(14)-2.1,at(14)+2.1]],2,()=>[.066])
      }
      surface([[661,cx-15,cx+15],[682,cx-21,cx+19],[715,cx-27,cx+23],
        [731,cx-26,cx+25],[761,cx-31,cx+29],[810,cx-half+4,cx+half-4],[hem,cx-half,cx+half]],
        36,(u,row)=>{const wave=Math.cos(u*Math.PI*8+row*.16)
          return [.036+.019*Math.sin(u*Math.PI)+.012*wave+(row===3?.009:0),row===6?3.1*Math.sin(u*Math.PI*3)+1.5*wave:0]})
    }
    oval(1451,735,17,8,.084)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  return geometry
}
module.exports={paintedWall}

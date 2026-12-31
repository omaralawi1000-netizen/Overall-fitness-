package dev.aven2.home.land

/**
 * What the screen over the land hands it for each picture: where the number and the glass stand, how far they are.
 * The screen writes one on its own thread; the land copies it before it draws, so neither ever waits for the other.
 */
class LandInput {
  private class V(val name: String, val comps: Int, size: Int) { val v = FloatArray(size) }
  private val all = ArrayList<V>()
  private fun v(name: String, comps: Int, n: Int = 1) = V(name, comps, comps * n).also { all.add(it) }.v

  // the number (all in the screen's pixels)
  val numBox = v("uNumBox", 2); val skyA = v("uSnA", 4); val skyB = v("uSnB", 4); val skyW = v("uSnW", 4); val mir = v("uMir", 3)
  val numA = v("uNumA", 4); val numB = v("uNumB", 4); val numF = v("uNumF", 4); val numFy = v("uNumFy", 1); val numW = v("uNumW", 3)
  val numInk = v("uNumInk", 3); val numK = v("uNumK", 4); val pol = v("uPol", 2); /** its glow, and how much there is of its own digits (their reflection and their light come and go more slowly: echo) */ val numE = v("uNumE", 2); val leaf = v("uLeaf", 3)
  // the days before it
  val pastA = v("uPst", 4, 5); val pastB = v("uPsk", 4, 5); val pastQ = v("uPsq", 4); val pastBox = v("uPsb", 4); val pastI = v("uPsi", 1)
  // rings on the water
  val rings = v("uRip", 4, 6)
  // the words' guard: the top of the picture held just far enough that they read
  val guard = v("uInkG", 4)
  // glass that the land draws itself (off while the count in glassN is 0)
  val barBox = v("uGl", 4, 4); val barR = v("uGr", 4); val barA = v("uGa", 4); val barW = v("uGw", 4); val light = v("uGx", 4); val touch = v("uTch", 3)
  val frost = v("uFrostA", 1); val boxes = v("uHb", 4, PANES); val boxM = v("uHm", 4, PANES); val boxT = v("uHt", 4, PANES); val boxN = v("uHn", 4); val openA = v("uHa", 1)
  val ground = v("uHe", 4); val glass = v("uHz2", 4); val keep = v("uHz3", 1); val glassSky = v("uGlassSky", 3); val top = v("uTop", 1); val dim = v("uDim", 1)
  val pill = v("uPl", 4); val pillM = v("uPm", 4)

  /** Each digit: from, to (in its picture), left, top, bottom, layer, strength, size. */
  val strips = FloatArray(8 * 16); var stripN = 0; var stripCut = 1e6f
  /** The numbers' pictures, one a layer; a changed one is drawn again. */
  val layers = arrayOfNulls<NumText>(6); var past: List<NumText> = emptyList()

  var place = 0
  /** On the way to another place: which, and how far (0 to 1). */
  var flyTo = -1; var flyQ = 0f; var flyMore = 0f
  var sunTop = 90f          // the sun stands no higher than this, whatever the hour (HomeStage.sunTop)
  var sceneMs = 0.0; var lat = 56.2f; var lon = 10.2f
  var cloudSpeed = 1f       // more than 1 while the day runs by under the finger
  var calm = false          // he wants no movement on his phone
  var moving = false        // something of the screen's moves: the land keeps the screen's pace
  var glassOnly = false     // only the glass moves: the place behind may be drawn every other time
  var echo = 1f             // how much there is of the number's reflection and its light (HomeStage.echo); the digits' own strength is told without it
  val holes = FloatArray(4 * HOLES); var holeN = 0   // where glass hides the land (left, top, right, bottom in the screen's pixels): it isn't finished there
  var hidden = false        // all of it lies under glass
  var stirred = 0L          // when he last touched it (ms on the land's clock)
  var awake = 24f           // how long the land lives on after that, in seconds
  var detail = 1f

  init { numBox[0] = 1f; numBox[1] = 1f; skyW.fill(1f); numFy[0] = 1e6f; mir[0] = 1f; light[1] = 1f; ground[1] = 1f; glass[0] = 26f; glass[3] = 26f; barR.fill(1f); boxN[1] = -1f; boxN[2] = 1e6f; boxN[3] = -1e6f; barBox[1] = 1e6f; barBox[5] = 1e6f; barBox[9] = 1e6f; barBox[13] = 1e6f; ground[0] = 1e6f; numW.fill(1f) }

  fun copyFrom(o: LandInput) {
    for (i in all.indices) System.arraycopy(o.all[i].v, 0, all[i].v, 0, all[i].v.size)
    System.arraycopy(o.strips, 0, strips, 0, strips.size); stripN = o.stripN; stripCut = o.stripCut
    for (i in layers.indices) layers[i] = o.layers[i]
    past = o.past; place = o.place; flyTo = o.flyTo; flyQ = o.flyQ; flyMore = o.flyMore; sceneMs = o.sceneMs; sunTop = o.sunTop; lat = o.lat; lon = o.lon; cloudSpeed = o.cloudSpeed; calm = o.calm; moving = o.moving; awake = o.awake; glassOnly = o.glassOnly; echo = o.echo; System.arraycopy(o.holes, 0, holes, 0, holes.size); holeN = o.holeN; hidden = o.hidden; stirred = o.stirred; detail = o.detail
  }
  /** Would the land look the same with this one? (Not asked: the time of day, and where glass lies over it.) */
  fun same(o: LandInput): Boolean {
    if (echo != o.echo || place != o.place || flyTo != o.flyTo || flyQ != o.flyQ || flyMore != o.flyMore || stripN != o.stripN || stripCut != o.stripCut || detail != o.detail || lat != o.lat || lon != o.lon || past !== o.past) return false
    for (i in 0 until stripN * 8) if (strips[i] != o.strips[i]) return false; for (i in layers.indices) if (layers[i] !== o.layers[i]) return false
    for (i in all.indices) if (!all[i].v.contentEquals(o.all[i].v)) return false; return true
  }
  /** Does the same number stand in the same place, however much of it there is? */
  fun stands(o: LandInput): Boolean {
    if (place != o.place || flyTo != o.flyTo || stripN != o.stripN || stripCut != o.stripCut || past !== o.past) return false
    for (i in 0 until stripN * 8) if (strips[i] != o.strips[i]) return false; for (i in layers.indices) if (layers[i] !== o.layers[i]) return false; return true
  }
  /** By the name the shaders know it by (for pictures that repeat the sketch's). */
  internal fun set(name: String, x: FloatArray) { all.find { it.name == name }?.let { System.arraycopy(x, 0, it.v, 0, minOf(x.size, it.v.size)) } }
  internal fun tell(u: Uniforms) { for (i in all.indices) u.fv(all[i].name, all[i].comps, all[i].v) }
  companion object { const val HOLES = 26; /** So many panes of glass at most (export-land.cjs, glass.agsl). */ const val PANES = 20 }
}

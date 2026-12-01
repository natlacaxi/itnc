// ListeFichiers.kt — liste les fichiers d'un dossier, regroupes par extension (hors .git).
// Fichier fourni tel quel : il n'est PAS execute par la publication GitHub Pages (il faut le compiler avec Kotlin : kotlinc ListeFichiers.kt -include-runtime -d liste.jar).
import java.io.File

fun main(args: Array<String>) {
    val racine = File(args.firstOrNull() ?: ".")
    val fichiers = racine.walkTopDown()
        .onEnter { it.name != ".git" }
        .filter { it.isFile }
        .toList()
    val parExtension = fichiers.groupBy { it.extension.ifEmpty { "(sans extension)" } }
    println("=== ${fichiers.size} fichiers dans ${racine.absolutePath} ===")
    for ((ext, liste) in parExtension.toSortedMap()) {
        val ko = liste.sumOf { it.length() } / 1024.0
        println("%-18s %5d fichiers  %9.1f Ko".format(ext, liste.size, ko))
    }
    println()
    for (f in fichiers.sortedBy { it.path }) {
        println("%9d  %s".format(f.length(), f.relativeTo(racine).path))
    }
}

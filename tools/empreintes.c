/* empreintes.c — calcule l'empreinte CRC32 et la taille de chaque fichier d'un dossier (hors .git).
   Compilation : gcc -O2 -o empreintes tools/empreintes.c      Utilisation : ./empreintes <dossier>
   Sortie : « CRC32  taille  chemin » (une ligne par fichier) puis le nombre de fichiers. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <dirent.h>
#include <sys/stat.h>

static unsigned int table[256];
static unsigned long nfiles = 0, nbytes = 0;

static void init_table(void) {
    for (unsigned int i = 0; i < 256; i++) {
        unsigned int c = i;
        for (int k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
        table[i] = c;
    }
}

static int crc_file(const char *path, unsigned int *out, long *size) {
    FILE *f = fopen(path, "rb");
    if (!f) return -1;
    unsigned char buf[65536];
    unsigned int crc = 0xFFFFFFFFu;
    size_t n;
    *size = 0;
    while ((n = fread(buf, 1, sizeof buf, f)) > 0) {
        for (size_t i = 0; i < n; i++) crc = table[(crc ^ buf[i]) & 0xFF] ^ (crc >> 8);
        *size += (long)n;
    }
    fclose(f);
    *out = crc ^ 0xFFFFFFFFu;
    return 0;
}

static int cmp(const void *a, const void *b) { return strcmp(*(char *const *)a, *(char *const *)b); }

static void walk(const char *dir, const char *rel) {
    DIR *d = opendir(dir);
    if (!d) return;
    char **names = NULL; size_t cnt = 0, cap = 0;
    struct dirent *e;
    while ((e = readdir(d))) {
        if (!strcmp(e->d_name, ".") || !strcmp(e->d_name, "..") || !strcmp(e->d_name, ".git")) continue;
        if (cnt == cap) { cap = cap ? cap * 2 : 64; names = realloc(names, cap * sizeof *names); }
        names[cnt++] = strdup(e->d_name);
    }
    closedir(d);
    qsort(names, cnt, sizeof *names, cmp);
    for (size_t i = 0; i < cnt; i++) {
        char full[4096], r[4096];
        snprintf(full, sizeof full, "%s/%s", dir, names[i]);
        snprintf(r, sizeof r, "%s%s%s", rel, *rel ? "/" : "", names[i]);
        struct stat st;
        if (stat(full, &st) != 0) { free(names[i]); continue; }
        if (S_ISDIR(st.st_mode)) walk(full, r);
        else {
            unsigned int crc; long size;
            if (crc_file(full, &crc, &size) == 0) { printf("%08x %9ld  %s\n", crc, size, r); nfiles++; nbytes += (unsigned long)size; }
        }
        free(names[i]);
    }
    free(names);
}

int main(int argc, char **argv) {
    init_table();
    walk(argc > 1 ? argv[1] : ".", "");
    printf("-- %lu fichiers, %lu octets --\n", nfiles, nbytes);
    return 0;
}

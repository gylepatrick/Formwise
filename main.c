#include<stdio.h>

int main() {
    FILE *____;

    ____ = fopen("example.txt", "r");
    if (____ == NULL) {
        printf("Error opening file.\n");
        return 1;
    }
    fclose(____);
    return 0;
}
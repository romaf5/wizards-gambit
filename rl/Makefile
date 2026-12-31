CXXFLAGS = -std=c++20 -O3 -march=native -Wall -Wextra -Wconversion

all: build/libwg.so build/trace

build/libwg.so: env.cpp env.hpp | build
	$(CXX) $(CXXFLAGS) -fPIC -shared -fopenmp env.cpp -o $@
build/trace: trace.cpp env.hpp | build
	$(CXX) $(CXXFLAGS) -fsanitize=address,undefined trace.cpp -o $@
build:
	mkdir -p build

fixtures: build/trace
	for n in 2 3 4 5 6; do ./build/trace $$n 6 $$((n + 100)) > ../test/fixtures/tr$$n.json; done

.PHONY: all fixtures
